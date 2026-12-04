"""Monta o PatientCase (formato do front) a partir do registro e do motor. Sem efeitos colaterais."""
from __future__ import annotations

import hashlib
from datetime import date

from app import engine
from app.schemas import (ClinicalDataOut, Evaluation, ExamOut, Factor, PatientCaseOut,
                         PatientRecord, PharmaAlert, PreviousCreatinine, RedFlag, Soap, SoapItem)

BAND = {"URGENTE": "URGENCIA", "ALTA": "ALTA", "MEDIA": "MEDIA", "BAIXA": "BAIXA"}
_RANK = {"URGENCIA": 0, "ALTA": 2, "MEDIA": 3, "BAIXA": 4}
_CATEGORY = {
    "sindrome_coronariana": "Cardiovascular", "sincope_convulsao": "Neurológico",
    "dispneia": "Respiratório", "edema_com_dispneia": "Respiratório",
    "deficit_neurologico": "Neurológico", "anuria": "Renal/Metabólico",
    "vomitos_incoerciveis": "Renal/Metabólico", "hipoglicemia_grave": "Renal/Metabólico",
    "sangramento": "Cardiovascular",
}
REFERRAL_TEXT = {
    "PRESENCIAL_UPA": "Atendimento presencial de urgência (UPA / SAMU 192)",
    "TELEINTERCONSULTA_NEFRO": "Teleconsulta APS prioritária + teleinterconsulta com nefrologia",
    "TELECONSULTA_APS": "Teleconsulta na Atenção Primária",
    "ROTINA_UBS": "Acompanhamento de rotina na UBS",
}


def br(value: float, digits: int = 1) -> str:
    return f"{value:.{digits}f}".replace(".", ",")


def _months(since: date, today: date) -> int:
    return max(round((today - since).days / 30.44), 0)


def _last_confirmed_creatinine(record: PatientRecord) -> tuple[float, date] | None:
    exam = record.exame
    if exam and exam.confirmadoPorProfissional and exam.dataExame:
        return exam.creatininaExtraida, exam.dataExame
    h = record.creatininaHistorica
    return (h.valorMgDl, h.data) if h else None


class CaseAnalysis:
    """Resultado do motor + o que é derivado dele (sugestão, alarme, conduta proposta)."""

    def __init__(self, record: PatientRecord, today: date):
        self.record, self.today = record, today
        self.out = engine.evaluate(record, today)
        self.alarm = engine.check_alarm(engine.patient_texts(record), record.sinaisLlm)
        self.review_ids = {s["id"] for s in self.alarm["sinais"] if s["tipo"] == "REVISAO"}

    @property
    def red_flag(self) -> RedFlag | None:
        if not self.alarm["bloqueia"]:
            return None
        urgent = [s for s in self.alarm["sinais"] if s["tipo"] == "URGENCIA"]
        return RedFlag(code=self.alarm["codigo_auditoria"] or "RED_FLAG",
                       label="; ".join(s["descricao"] for s in urgent),
                       categoria=_CATEGORY.get(urgent[0]["id"], "Cardiovascular"))

    @property
    def band(self) -> str:
        band = BAND[self.out.prioridade]
        if self.record.reabertoPorCheckIn and _RANK[band] > _RANK["ALTA"]:
            return "ALTA"
        return band

    @property
    def rank(self) -> int:
        if self.band == "URGENCIA":
            return 0
        return 1 if self.record.reabertoPorCheckIn else _RANK[self.band]

    @property
    def referral(self) -> str:
        if self.out.prioridade == "URGENTE":
            return "PRESENCIAL_UPA"
        if self.out.sugere_teleinterconsulta_nefrologia:
            return "TELEINTERCONSULTA_NEFRO"
        if self.band == "BAIXA" and not self.out.sugestoes_exames:
            return "ROTINA_UBS"
        return "TELECONSULTA_APS"

    @property
    def exams(self) -> list[str]:
        return [f"{x['exame']} ({x['prioridade']})" for x in self.out.sugestoes_exames]

    @property
    def draft_conduct(self) -> str:
        if self.referral == "PRESENCIAL_UPA":
            return ("Atendimento presencial de urgência (UPA / SAMU 192) orientado. "
                    "Equipe da UBS deve fazer contato após o atendimento.")
        parts = [f"{REFERRAL_TEXT[self.referral]}."]
        parts += [a["mensagem"] for a in self.out.alertas_medicamentos]
        if self.out.sugestoes_exames:
            parts.append("Solicitar: " + "; ".join(x["exame"] for x in self.out.sugestoes_exames) + ".")
        if "renovar_receita" in self.review_ids:
            parts.append("Não renovar a receita sem avaliação.")
        return " ".join(parts)

    @property
    def fingerprint(self) -> str:
        return hashlib.sha256(f"{self.referral}|{self.draft_conduct}".encode()).hexdigest()[:16]

    @property
    def signature(self) -> str:
        a = self.out.auditoria
        return f"{self.out.prioridade}|{','.join(a['regras_acionadas'])}|{a['codigo_alarme']}"


def _evaluation(an: CaseAnalysis) -> Evaluation:
    r, out, today = an.record, an.out, an.today
    confirmed = bool(r.exame and r.exame.confirmadoPorProfissional)
    renal = (out.funcao_renal or {}) if confirmed else {}
    history = r.creatininaHistorica
    previous = engine.tfg(history.valorMgDl, r.clinical.idade, r.clinical.sexo) if history else None
    model = engine.model_band(r, today)
    factors = [Factor(fator=f["texto"],
                      impacto="alto" if f["peso"] >= 0.5 else "medio" if f["peso"] >= 0.25 else "baixo")
               for f in model["fatores"] if f["peso"] is not None]
    last = _last_confirmed_creatinine(r)
    gap = engine.has_screening_gap(last[1] if last else None, today, r.clinical.has or r.clinical.dm)

    pending = list(out.pendencias)
    if r.exame and not confirmed and not any("conferência" in p for p in pending):
        pending.insert(0, "Exame anexado aguardando conferência do profissional; nenhum valor dele foi usado.")
    if an.review_ids & {"troca_medicacao", "prescricao_automatica"}:
        pending.append("Paciente pediu mudança de medicação ou receita: responder somente após avaliação.")

    flag = an.red_flag
    if flag:
        reason = f"BLOQUEIO DE URGÊNCIA · {flag.label} ({flag.code})"
    elif r.reabertoPorCheckIn:
        reason = "Reaberto pelo check-in pós-consulta (relato de piora)"
    elif (out.prioridade == out.faixa_modelo == "ALTA" and out.tfg is None and factors):
        reason = "Modelo preditivo: faixa ALTA · " + ", ".join(f.fator for f in factors[:2])
    else:
        reason = out.motivos[0] if out.motivos else "Prioridade definida pelos fatores clínicos do modelo"

    return Evaluation(
        faixaFinal=an.band, faixaMl=model["faixa"], topFatoresMl=factors,
        tfgCkdEpi=out.tfg if confirmed else None,
        estagioKdigo=engine.stage(out.tfg) if confirmed and out.tfg is not None else None,
        tfgAnterior=previous, estagioAnterior=engine.stage(previous) if previous is not None else None,
        quedaAnualTfg=renal.get("queda_tfg_ano"),
        progressaoRapida=engine.is_rapid_decline(renal.get("queda_tfg_ano")),
        cronicidadeConfirmada=bool(renal.get("cronicidade_confirmada")),
        criterioNefrologia=out.sugere_teleinterconsulta_nefrologia,
        alertaTfg=engine.tfg_alert_message(out.tfg),
        alertasFarmacologicos=[
            PharmaAlert(id=f"farm-{a['medicamento']}", medicamento=a["medicamento"],
                        severidade="critico" if a["gravidade"] == "alta" else "alto",
                        titulo=f"Avaliar {a['medicamento']}", descricao=a["mensagem"])
            for a in out.alertas_medicamentos],
        lacunaRastreio=gap, redFlagAtivo=flag, motivoPrincipalFila=reason,
        motivos=out.motivos, fatoresRegistrados=out.fatores_registrados,
        pendencias=pending, avisos=out.avisos[:2],
    )


def _soap(an: CaseAnalysis, ev: Evaluation) -> Soap:
    """RF10: montado por código a partir dos dados, para cada frase ter origem rastreável."""
    r, c = an.record, an.record.clinical
    chat, pec, rules = "Chat / WhatsApp", "Histórico PEC (sintético)", "Motor de regras"

    subjective = [SoapItem(texto=t, origem=chat) for t in r.relatosEstruturados[-4:]]
    subjective += [SoapItem(texto=f"Nas palavras do paciente: “{m.text}”", origem=chat)
                   for m in r.mensagens if m.sender == "patient" and m.fromPatientText][-3:]
    if not subjective:
        subjective = [SoapItem(texto="Aguardando relato do paciente.", origem=chat)]

    conditions = ", ".join(x for x in (f"HAS ({c.tempoHasAnos:g}a)" if c.has else "",
                                       f"DM ({c.tempoDmAnos:g}a)" if c.dm else "") if x)
    hba1c = f", HbA1c {br(c.hba1c)}%" if c.hba1c is not None else ", HbA1c não disponível"
    objective = [
        SoapItem(texto=f"{c.idade} anos, {c.sexo}, {conditions}. PA {c.pas:g}x{c.pad:g} mmHg, "
                       f"IMC {br(c.imc)} kg/m²{hba1c}.", origem=pec),
        SoapItem(texto="Medicamentos em uso: " + (", ".join(r.medicamentos) or "nenhum registrado") + ".",
                 origem=pec),
    ]
    if r.creatininaHistorica:
        h = r.creatininaHistorica
        objective.append(SoapItem(
            texto=f"Creatinina anterior ({h.data:%d/%m/%Y}): {br(h.valorMgDl, 2)} mg/dL, "
                  f"TFGe {br(ev.tfgAnterior)} ({ev.estagioAnterior}).", origem=pec))
    exam = r.exame
    if exam and exam.confirmadoPorProfissional:
        values = [f"creatinina {br(exam.creatininaExtraida, 2)} mg/dL",
                  f"TFGe {br(ev.tfgCkdEpi)} ({ev.estagioKdigo})" if ev.tfgCkdEpi is not None else "",
                  f"potássio {br(exam.potassioMEqL)} mEq/L" if exam.potassioMEqL is not None else "",
                  f"ureia {exam.ureiaMgDl:g} mg/dL" if exam.ureiaMgDl is not None else ""]
        objective.append(SoapItem(texto=f"Exame de {exam.dataExame:%d/%m/%Y}: "
                                        + ", ".join(v for v in values if v) + ".", origem="Exame confirmado"))
    elif exam:
        objective.append(SoapItem(texto="Foto de exame anexada, aguardando conferência. Valores não utilizados.",
                                  origem=chat))

    assessment = [SoapItem(texto=m, origem=rules) for m in an.out.motivos]
    assessment += [SoapItem(texto=a["mensagem"], origem=rules) for a in an.out.alertas_medicamentos]
    plan = [SoapItem(texto=REFERRAL_TEXT[an.referral] + " (sugestão).", origem=rules)]
    plan += [SoapItem(texto=f"Sugerir: {x}", origem=rules) for x in an.exams]
    return Soap(subjetivo=subjective, objetivo=objective, avaliacao=assessment, planoSugerido=plan)


def build_case(record: PatientRecord, today: date, analysis: CaseAnalysis | None = None) -> PatientCaseOut:
    an = analysis or CaseAnalysis(record, today)
    ev = _evaluation(an)
    c, h = record.clinical, record.creatininaHistorica
    last = _last_confirmed_creatinine(record)
    previous = None
    if h:
        months = _months(h.data, today)
        previous = PreviousCreatinine(valorMgDl=h.valorMgDl, mesesAtras=months,
                                      dataLabel=f"Há {months} meses (no PEC)")
    exam = None
    if record.exame:
        data = record.exame.model_dump(exclude={"storedFile", "dataExame"})
        collected = record.exame.dataExame
        data["dataExame"] = f"{collected:%d/%m/%Y}" if collected else "não identificada"
        exam = ExamOut(**data)

    decision = record.decisao
    if decision.action in ("approved", "edited"):
        conduct = decision.conduct or ""
    else:
        conduct = "" if decision.action == "rejected" else an.draft_conduct

    return PatientCaseOut(
        id=record.id, nomeFicticio=record.nomeFicticio, perfilSocial=record.perfilSocial,
        iniciais=record.iniciais, cpfMascarado=record.cpfMascarado, unidade=record.unidade,
        consentimento=record.consentimento,
        dadosClinicos=ClinicalDataOut(
            **c.model_dump(exclude={"dataHba1c", "dataPa", "usaInsulina"}),
            mesesSemCreatinina=_months(last[1], today) if last else None, creatininaAnterior=previous),
        medicamentos=record.medicamentos, queixaPrincipal=record.queixaPrincipal, examePendente=exam,
        mensagens=record.mensagens, redFlagDetectado=ev.redFlagAtivo,
        reabertoPorCheckIn=record.reabertoPorCheckIn, sugestaoEncaminhamento=an.referral,
        justificativaEncaminhamento=" ".join(f"{m.rstrip('.')}." for m in an.out.motivos), examesSugeridos=an.exams,
        decisaoProfissional=decision.action, condutaEditada=conduct, soap=_soap(an, ev),
        planoPosConsulta=record.plano, avaliacao=ev,
    )
