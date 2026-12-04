"""
Casos de uso da jornada: consentimento, conversa, exame, conferência, decisão, plano e check-in.

Regra geral: chamadas ao LLM acontecem FORA da transação; mudanças de estado, dentro.
"""
from __future__ import annotations

import json
import re
import uuid
from datetime import date, datetime

from app import engine
from app.config import BACKEND_DIR, Settings
from app.errors import Conflict, ConsentRequired, InvalidInput
from app.llm_service import LabExtraction, LLMService
from app.privacy import mask_pii
from app.schemas import (ChatMessage, ClinicalPatch, DecisionState, Exam, HistoricCreatinine,
                         PatientCaseOut, PatientRecord, Plan, PlanContent)
from app.services.case_view import CaseAnalysis, br, build_case
from app.services.files import display_name, save_upload
from app.storage import Storage

SEED_FILE = BACKEND_DIR / "data" / "seed_patients.json"
SYSTEM_ACTOR, LLM_ACTOR = "IA · Motor de Regras", "IA · LLM"

REPLY_ACK = "Recebi sua mensagem e organizei tudo para a equipe da UBS avaliar."
REPLY_SCOPE = ("Por segurança, não posso prescrever nem mudar doses. Registrei seu pedido para um "
               "profissional avaliar na consulta.")
REPLY_RENEWAL = ("Registrei seu pedido de receita. A renovação depende da avaliação de um profissional; "
                 "a equipe vai olhar seu caso.")
REPLY_PHOTO = "Foto recebida! Um profissional vai conferir o resultado antes de qualquer cálculo."
REPLY_PHOTO_UNREADABLE = ("Recebi o arquivo, mas não consegui ler o resultado com segurança. A equipe vai "
                          "conferir manualmente. Se puder, envie outra foto bem iluminada.")
DEFAULT_WARNINGS = [
    "Dor ou aperto no peito, falta de ar de repente ou fraqueza em um lado do corpo: procure a UPA ou ligue 192.",
    "Se parar de urinar ou o inchaço aumentar rápido, procure atendimento no mesmo dia.",
]
# Textos do plano sem LLM, para o paciente, quando o profissional APROVA a sugestão
PLAIN_REFERRAL = {
    "TELEINTERCONSULTA_NEFRO": ("Você terá uma consulta à distância com a equipe da UBS, e a equipe vai "
                                "conversar com um especialista em rins sobre o seu caso."),
    "TELECONSULTA_APS": "Você terá uma consulta à distância com a equipe da UBS.",
    "ROTINA_UBS": "Você segue com o acompanhamento de rotina na UBS.",
}
PLAIN_EXAMS = [
    ("RAC", "exame de urina para ver como estão os rins"),
    ("creatinina", "exame de sangue dos rins (creatinina)"),
    ("potássio", "exame de sangue do potássio"),
    ("lipídico", "exame de sangue do colesterol"),
    ("HbA1c", "exame de sangue do açúcar dos últimos meses"),
    ("MRPA", "medir a pressão em casa e anotar"),
]
_WORSENING = re.compile(r"\b(piorei|piorou|piorando|estou pior|to pior|tô pior|me sinto pior)\b", re.I)
_UNSAFE_QUESTION = re.compile(r"tome|tomar|pare|parar|suspend|dose|diagn|receita|doença|http", re.I)


def _now() -> str:
    return datetime.now().strftime("%H:%M")


def _message(sender: str, text: str, **extra) -> ChatMessage:
    return ChatMessage(id=f"msg-{uuid.uuid4().hex[:12]}", sender=sender, text=text, timestamp=_now(), **extra)


def _plain_fallback(an: CaseAnalysis, conduct: str) -> tuple[str, list[str]]:
    """
    Plano sem LLM. Sugestão aprovada: frases prontas, derivadas dos mesmos dados que o
    profissional aprovou. Conduta escrita por ele: repetida sem reinterpretar (ele revisa).
    """
    reminders: list[str] = []
    for item in an.out.sugestoes_exames:
        plain = next((text for key, text in PLAIN_EXAMS if key in item["exame"]), item["exame"])
        reminders.append(f"Fazer: {plain}.")
    if reminders:
        reminders.append("Quando tiver o resultado, envie a foto por aqui. Em cerca de 15 dias vamos perguntar.")

    if conduct == an.draft_conduct:
        summary = ["Sua consulta foi registrada.", PLAIN_REFERRAL[an.referral]]
        medicines = [a["medicamento"] for a in an.out.alertas_medicamentos]
        if medicines:
            summary.append(f"Um profissional precisa rever com você: {', '.join(medicines)}.")
        if "renovar_receita" in an.review_ids:
            summary.append("A receita só será renovada depois dessa avaliação.")
        text = " ".join(summary)
    else:
        text = f"Sua consulta foi registrada. Orientação do profissional: {conduct}"
    reminders.append("Antes de mudar qualquer remédio por conta própria, fale com a UBS.")
    return text[:1500], reminders[:10]


def _safe_question(question: str | None) -> str | None:
    """A única frase livre do LLM que chega ao paciente: só uma pergunta curta e inofensiva."""
    q = (question or "").strip()
    return q if q and len(q) <= 160 and q.endswith("?") and not _UNSAFE_QUESTION.search(q) else None


class CareService:
    def __init__(self, storage: Storage, llm: LLMService, settings: Settings):
        self.storage, self.llm, self.settings = storage, llm, settings

    # ---------------------------------------------------------------- leitura
    def view(self, patient_id: str) -> PatientCaseOut:
        return build_case(self.storage.get(patient_id), self.settings.today())

    def queue(self) -> list[PatientCaseOut]:
        """RF09: fila ordenada por prioridade; empate pela idade."""
        today = self.settings.today()
        items = [(CaseAnalysis(r, today), r) for r in self.storage.list_patients()]
        items.sort(key=lambda x: (x[0].rank, -x[1].clinical.idade))
        return [build_case(r, today, an) for an, r in items]

    # ---------------------------------------------------------------- auxiliares
    def _audit(self, record: PatientRecord, actor: str, action: str, detail: str,
               severity: str = "info", rule: str | None = None, technical: dict | None = None) -> None:
        self.storage.add_audit(record.nomeFicticio, actor, action, detail, severity, rule, technical)

    def _require_consent(self, record: PatientRecord) -> None:
        if record.consentimento != "accepted":
            raise ConsentRequired("É preciso aceitar o termo de consentimento antes de continuar.")

    def _mask(self, record: PatientRecord, text: str) -> str:
        return mask_pii(text, [record.nomeFicticio])

    def _refresh(self, record: PatientRecord) -> CaseAnalysis:
        """Recalcula, registra alertas novos e invalida decisão tomada sobre sugestão antiga."""
        an = CaseAnalysis(record, self.settings.today())
        if an.signature != record.assinaturaRegras:
            record.assinaturaRegras = an.signature
            rules = an.out.auditoria["regras_acionadas"]
            if rules:
                flag = an.red_flag
                self._audit(
                    record, SYSTEM_ACTOR,
                    "Bloqueio de urgência acionado (RF07 / RN03)" if flag
                    else f"Regras avaliadas: prioridade {an.band}",
                    flag.label if flag else " ".join(an.out.motivos) or "Sem alertas.",
                    "critical" if flag else "warning",
                    flag.code if flag else ", ".join(rules), an.out.auditoria)
        if record.decisao.action != "pending" and record.decisao.basis != an.fingerprint:
            record.decisao = DecisionState()
            self._audit(record, SYSTEM_ACTOR, "Decisão anterior invalidada",
                        "Os dados mudaram e a sugestão precisa ser avaliada novamente.", "warning")
        return an

    # ---------------------------------------------------------------- consentimento (RF01)
    def set_consent(self, patient_id: str, accept: bool | None) -> PatientCaseOut:
        with self.storage.edit(patient_id) as record:
            record.consentimento = {True: "accepted", False: "declined", None: "pending"}[accept]
            if accept is True:
                self._audit(record, "Paciente", "Consentimento LGPD aceito",
                            "Uso assistivo de IA, compartilhamento com a equipe da UBS e lembretes.", "success")
            elif accept is False:
                self._audit(record, "Paciente", "Consentimento LGPD recusado",
                            "Fluxo digital bloqueado (RF01). Orientado a procurar a UBS.", "warning")
        return self.view(patient_id)

    # ---------------------------------------------------------------- conversa (RF02/RF03/RF07)
    def receive_message(self, patient_id: str, text: str,
                        channel: str = "web") -> tuple[PatientCaseOut, list[str]]:
        record = self.storage.get(patient_id)
        self._require_consent(record)

        extraction, source = None, "regra local (urgência não espera o LLM)"
        if not engine.check_alarm(text)["bloqueia"]:
            extraction, source = self.llm.extract_message(self._mask(record, text))

        with self.storage.edit(patient_id) as record:
            self._require_consent(record)
            record.mensagens.append(_message("patient", text, viaChannel=channel))
            llm_ids = list(extraction.sinais_alarme) if extraction else []
            record.sinaisLlm = sorted(set(record.sinaisLlm) | set(llm_ids))
            if extraction and extraction.queixa:
                duration = f" (duração: {extraction.duracao})" if extraction.duracao else ""
                record.relatosEstruturados.append(extraction.queixa + duration)
                record.queixaPrincipal = extraction.queixa

            alarm = engine.check_alarm(text, llm_ids)
            ids = {s["id"] for s in alarm["sinais"]}
            if alarm["bloqueia"]:
                sender, reply = "system_alert", alarm["orientacao"]
            elif ids & {"troca_medicacao", "prescricao_automatica"}:
                sender, reply = "assistant", REPLY_SCOPE
                self._audit(record, SYSTEM_ACTOR, "Recusa de segurança de escopo",
                            "Pedido de prescrição ou mudança de dose encaminhado ao profissional.",
                            "warning", "RECUSA_ESCOPO_PRESCRICAO")
            elif engine.check_alarm(engine.patient_texts(record), record.sinaisLlm)["bloqueia"]:
                sender, reply = "system_alert", engine.urgency_guidance()
            elif record.plano.enviado and _WORSENING.search(text):
                self._register_worsening(record, "Relato de piora em mensagem após o plano.")
                sender = "assistant"
                reply = "Sinto muito que tenha piorado. Reabri seu caso no topo da fila da UBS."
            else:
                reply = REPLY_RENEWAL if "renovar_receita" in ids else REPLY_ACK
                question = _safe_question(extraction.pergunta_complementar if extraction else None)
                sender, reply = "assistant", f"{reply} {question}" if question else reply
            record.mensagens.append(_message(sender, reply, viaChannel=channel))

            self._audit(record, LLM_ACTOR, "Mensagem recebida e estruturada",
                        f"Dados identificáveis mascarados antes do envio. Origem da extração: {source}.")
            self._refresh(record)
        return self.view(patient_id), [reply]

    # ---------------------------------------------------------------- exame (RF02/RF03)
    def upload_exam(self, patient_id: str, filename: str | None, content: bytes,
                    channel: str = "web") -> tuple[PatientCaseOut, list[str]]:
        self._require_consent(self.storage.get(patient_id))
        stored, mime = save_upload(content, self.settings.upload_dir, self.settings.max_upload_mb)
        lab, source = self.llm.extract_lab(content, mime, self.settings.allow_external_image_analysis)
        url = f"{self.settings.public_base_url.rstrip('/')}/api/files/{stored}"
        name = display_name(filename)

        with self.storage.edit(patient_id) as record:
            self._require_consent(record)
            self._archive_confirmed_exam(record)
            record.exame = self._exam_from(lab, name, url, stored, source)
            readable = record.exame.creatininaExtraida is not None
            reply = REPLY_PHOTO if readable else REPLY_PHOTO_UNREADABLE
            record.mensagens.append(_message(
                "patient", "Enviei a foto do meu exame.", viaChannel=channel, fromPatientText=False,
                attachmentName=name, attachmentImageUrl=url if mime.startswith("image/") else None))
            record.mensagens.append(_message("assistant", reply, viaChannel=channel))
            self._audit(record, LLM_ACTOR,
                        "Exame extraído, pendente de conferência (RF04)" if readable
                        else "Exame sem leitura automática",
                        f"Origem da leitura: {source}.", "info" if readable else "warning")
            self._refresh(record)
        return self.view(patient_id), [reply]

    def _exam_from(self, lab: LabExtraction | None, name: str, url: str, stored: str, source: str) -> Exam:
        exam = Exam(id=f"ex-{uuid.uuid4().hex[:10]}", nomeArquivo=name, imageUrl=url,
                    storedFile=stored, fonteExtracao=source)
        if lab is None or not lab.legivel:
            return exam

        def within(value: float | None, low: float, high: float) -> float | None:
            return value if value is not None and low <= value <= high else None

        try:
            collected = date.fromisoformat(lab.data_coleta) if lab.data_coleta else None
        except ValueError:
            collected = None
        exam.dataExame = collected if collected and collected <= self.settings.today() else None
        # unidade diferente de mg/dL ou valor implausível: o profissional digita
        unit = (lab.creatinina_unidade or "").replace(" ", "").lower()
        exam.creatininaExtraida = within(lab.creatinina_mg_dl, 0.1, 25) if unit == "mg/dl" else None
        exam.ureiaMgDl = within(lab.ureia_mg_dl, 1, 500)
        exam.potassioMEqL = within(lab.potassio_meq_l, 1, 12)
        exam.glicemiaJejumMgDl = within(lab.glicemia_jejum_mg_dl, 10, 1500)
        exam.hba1cPct = within(lab.hba1c_pct, 3, 20)
        exam.racMgG = within(lab.rac_mg_g, 0, 30000)
        exam.laboratorioFicticio = (lab.laboratorio or "")[:80]
        return exam

    def _archive_confirmed_exam(self, record: PatientRecord) -> None:
        """Um exame já conferido vira histórico antes de ser substituído."""
        old = record.exame
        if old and old.confirmadoPorProfissional and old.dataExame:
            history = record.creatininaHistorica
            if history is None or old.dataExame > history.data:
                record.creatininaHistorica = HistoricCreatinine(valorMgDl=old.creatininaExtraida,
                                                                data=old.dataExame)

    # ---------------------------------------------------------------- conferência (RF04/RF05)
    def confirm_exam(self, patient_id: str, creatinine: float, exam_date: date | None) -> PatientCaseOut:
        with self.storage.edit(patient_id) as record:
            if record.exame is None:
                raise Conflict("Não há exame anexado para conferir.")
            collected = exam_date or record.exame.dataExame
            if collected is None:
                raise InvalidInput("Informe a data da coleta (data_exame).")
            if collected > self.settings.today():
                raise InvalidInput("A data da coleta não pode estar no futuro.")
            read = record.exame.creatininaExtraida
            record.exame.creatininaExtraida = creatinine
            record.exame.dataExame = collected
            record.exame.confirmadoPorProfissional = True
            record.exame.confirmadoEm = _now()
            value = engine.tfg(creatinine, record.clinical.idade, record.clinical.sexo)
            corrected = "" if read in (None, creatinine) else f" Valor lido ({br(read, 2)}) foi corrigido."
            self._audit(record, "Profissional", f"Exame conferido: TFGe {br(value)} ({engine.stage(value)})",
                        f"Creatinina confirmada {br(creatinine, 2)} mg/dL; CKD-EPI 2021.{corrected}",
                        "critical" if value < 30 else "warning" if value < 60 else "success")
            self._refresh(record)
        return self.view(patient_id)

    # ---------------------------------------------------------------- recálculo ao vivo (RF08)
    def update_clinical(self, patient_id: str, patch: ClinicalPatch) -> PatientCaseOut:
        changes = {k: v for k, v in patch.model_dump(exclude_unset=True).items()
                   if v is not None or k == "hba1c"}
        with self.storage.edit(patient_id) as record:
            current = record.clinical.model_dump()
            changed = {k: v for k, v in changes.items() if current.get(k) != v}
            if changed:
                today = self.settings.today()
                extra = {}
                if {"pas", "pad"} & changed.keys():
                    extra["dataPa"] = today
                if "hba1c" in changed:
                    extra["dataHba1c"] = today if changed["hba1c"] is not None else None
                record.clinical = record.clinical.model_copy(update={**changed, **extra})
                self._audit(record, "Profissional", "Dados clínicos editados",
                            ", ".join(f"{k}={v}" for k, v in changed.items()))
                self._refresh(record)
        return self.view(patient_id)

    # ---------------------------------------------------------------- decisão (RF11/RN04)
    def decide(self, patient_id: str, action: str, conduct: str | None) -> PatientCaseOut:
        with self.storage.edit(patient_id) as record:
            an = self._refresh(record)
            if action == "edited" and not conduct:
                raise InvalidInput("Escreva a conduta editada.")
            text = {"approved": an.draft_conduct, "edited": conduct, "rejected": None}[action]
            record.decisao = DecisionState(action=action, conduct=text, basis=an.fingerprint)
            label = {"approved": "APROVADA", "edited": "EDITADA", "rejected": "RECUSADA"}[action]
            detail = (f"Conduta: “{self._mask(record, text)}”" if text
                      else "Sugestão descartada pelo profissional.")
            self._audit(record, "Profissional", f"Sugestão da IA {label} pelo profissional", detail,
                        "warning" if action == "rejected" else "success",
                        technical={"sugestao": an.draft_conduct, "fingerprint": an.fingerprint})
        return self.view(patient_id)

    # ---------------------------------------------------------------- plano (RF12/RF13)
    def _check_can_send(self, record: PatientRecord) -> CaseAnalysis:
        self._require_consent(record)
        an = CaseAnalysis(record, self.settings.today())
        if an.red_flag:
            raise Conflict("Teleconsulta bloqueada por sinal de alarme: encaminhar para atendimento presencial.")
        decision = record.decisao
        if (decision.action not in ("approved", "edited") or not decision.conduct
                or decision.basis != an.fingerprint):
            raise Conflict("Aprove ou edite a conduta antes de enviar o plano (RN04). "
                           "Se recusou a sugestão, registre a sua conduta em 'editar'.")
        return an

    def preview_plan(self, patient_id: str) -> PlanContent:
        """Traduz a conduta do PROFISSIONAL para linguagem simples, para ele revisar."""
        record = self.storage.get(patient_id)
        an = self._check_can_send(record)
        plain, source = self.llm.plain_plan(self._mask(record, record.decisao.conduct))
        usable = (plain and plain.resumo_simples.strip()
                  and not re.search(r"diagn[oó]stic", plain.resumo_simples, re.I))
        if usable:
            summary, reminders = plain.resumo_simples.strip()[:1500], plain.lembretes[:8]
        else:
            source = "modelo local (sem LLM)"
            summary, reminders = _plain_fallback(an, record.decisao.conduct)
        self._audit(record, LLM_ACTOR, "Rascunho do plano em linguagem simples", f"Origem: {source}.")
        return PlanContent(resumoSimples=summary, lembretes=reminders, sinaisAlerta=DEFAULT_WARNINGS)

    def finalize(self, patient_id: str, plan: PlanContent | None) -> tuple[PatientCaseOut, str]:
        reviewed = plan is not None
        plan = plan or self.preview_plan(patient_id)
        with self.storage.edit(patient_id) as record:
            self._check_can_send(record)
            record.plano = Plan(enviado=True, enviadoEm=_now(), **plan.model_dump())
            record.reabertoPorCheckIn = False
            self._audit(record, "Profissional", "Atendimento finalizado e plano enviado (RF12/RF13)",
                        "Plano revisado pelo profissional antes do envio." if reviewed
                        else "Plano gerado a partir da conduta registrada pelo profissional.", "success")
        warnings = "\n".join(f"• {x}" for x in plan.sinaisAlerta)
        text = "\n\n".join(filter(None, [
            "*Seu plano de cuidado*", plan.resumoSimples,
            "\n".join(f"• {x}" for x in plan.lembretes),
            f"*Sinais de alerta*\n{warnings}" if warnings else "",
            "Como você está? Responda *1* se está bem ou *2* se piorou.",
        ]))
        return self.view(patient_id), text

    # ---------------------------------------------------------------- check-in (RF14)
    def _register_worsening(self, record: PatientRecord, note: str) -> None:
        record.reabertoPorCheckIn = True
        record.plano.checkInStatus = "worsened"
        record.plano.checkInNote = note
        record.decisao = DecisionState()
        self._audit(record, "Paciente", "Check-in: PIORA, caso reaberto (RF14)",
                    "Paciente voltou ao topo da fila para reavaliação.", "critical", "CHECKIN_REABERTURA_FILA")

    def check_in(self, patient_id: str, status: str, note: str = "",
                 channel: str = "web") -> tuple[PatientCaseOut, list[str]]:
        with self.storage.edit(patient_id) as record:
            self._require_consent(record)
            if not record.plano.enviado:
                raise Conflict("O check-in só é possível depois do envio do plano.")
            replies: list[str] = []
            if note:
                record.mensagens.append(_message("patient", note, viaChannel=channel))
                alarm = engine.check_alarm(note)
                if alarm["bloqueia"]:
                    status = "worsened"
                    replies.append(alarm["orientacao"])
                    record.mensagens.append(_message("system_alert", alarm["orientacao"], viaChannel=channel))
            if status == "worsened":
                self._register_worsening(record, note or "Paciente relatou piora.")
                replies.append("Reabri seu caso no topo da fila da UBS.")
            else:
                record.plano.checkInStatus = "stable"
                record.plano.checkInNote = note or "Paciente relatou estar bem."
                self._audit(record, "Paciente", "Check-in pós-consulta: estável", "Segue o plano.", "success")
                replies.append("Que bom! Seu acompanhamento segue registrado na UBS.")
            self._refresh(record)
        return self.view(patient_id), replies

    # ---------------------------------------------------------------- demonstração
    def reset(self, blank: bool = False) -> None:
        """blank=True: sem mensagens, exame nem consentimento, para demonstrar ao vivo."""
        seed = json.loads(SEED_FILE.read_text(encoding="utf-8"))
        records = [PatientRecord.model_validate(item) for item in seed]
        if blank:
            for r in records:
                r.consentimento, r.mensagens, r.exame, r.queixaPrincipal = "pending", [], None, ""
        self.storage.new_audit_epoch()
        for r in records:
            if r.consentimento == "accepted":
                self._audit(r, "Paciente", "Consentimento LGPD aceito",
                            "Registro pré-carregado da demonstração.", "success")
            self._refresh(r)
        self.storage.replace_patients(records)
