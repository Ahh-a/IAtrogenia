"""
Adaptador das Camadas 1 (ML) e 2 (regras), entregues pela frente de ML em backend/ml/.

O restante do backend só conversa com este módulo. Os módulos do motor usam imports "planos",
por isso a pasta entra no sys.path.
"""
from __future__ import annotations

import sys
from datetime import date

from app.config import BACKEND_DIR

ML_DIR = BACKEND_DIR / "ml"
if str(ML_DIR) not in sys.path:
    sys.path.append(str(ML_DIR))

import prever  # noqa: E402
import regras  # noqa: E402
from servico_priorizacao import (VERSAO_REGRAS, EntradaPriorizacao,  # noqa: E402
                                 SaidaPriorizacao, priorizar)

from app.schemas import PatientRecord  # noqa: E402

ALARM_IDS = sorted(regras.IDS_URGENCIA)
REVIEW_IDS = sorted(p[0] for p in regras._PADROES if p[3] == "REVISAO")


def patient_texts(record: PatientRecord) -> str:
    return ". ".join(m.text for m in record.mensagens if m.sender == "patient" and m.fromPatientText)


def build_input(record: PatientRecord, today: date) -> EntradaPriorizacao:
    """
    Precedência: exame conferido > creatinina do prontuário > foto pendente.
    Uma foto que ninguém conferiu nunca substitui dado do prontuário (não pode apagar um alerta
    de TFG nem uma lacuna de rastreio). Sem histórico, ela entra com conferida=False: o motor
    gera a pendência e não calcula TFG.
    """
    c, exam, history = record.clinical, record.exame, record.creatininaHistorica
    data: dict = dict(
        paciente_id=record.id, idade=c.idade, sexo=c.sexo, imc=c.imc, pas=c.pas, pad=c.pad,
        hba1c=c.hba1c, tem_has=c.has, tem_dm=c.dm, anos_has=c.tempoHasAnos, anos_dm=c.tempoDmAnos,
        usa_insulina=c.usaInsulina, tabagista=c.tabagista in ("leve", "ativo"),
        medicamentos=record.medicamentos, data_pa=c.dataPa, data_hba1c=c.dataHba1c,
        texto_paciente=patient_texts(record), sinais_extraidos=record.sinaisLlm, hoje=today,
    )
    if exam and exam.confirmadoPorProfissional:
        data.update(creatinina=exam.creatininaExtraida, data_creatinina=exam.dataExame,
                    creatinina_conferida=True, potassio=exam.potassioMEqL, rac_mg_g=exam.racMgG,
                    data_rac=exam.dataExame if exam.racMgG is not None else None)
        if exam.hba1cPct is not None:
            data.update(hba1c=exam.hba1cPct, data_hba1c=exam.dataExame)
        if history:
            data.update(creatinina_anterior=history.valorMgDl, data_creatinina_anterior=history.data)
    elif history:
        data.update(creatinina=history.valorMgDl, data_creatinina=history.data, creatinina_conferida=True)
    elif exam and exam.creatininaExtraida is not None:
        data.update(creatinina=exam.creatininaExtraida, data_creatinina=exam.dataExame,
                    creatinina_conferida=False)
    return EntradaPriorizacao(**data)


def evaluate(record: PatientRecord, today: date) -> SaidaPriorizacao:
    return priorizar(build_input(record, today))


def model_band(record: PatientRecord, today: date) -> dict:
    """Camada 1 isolada (sem creatinina), para o cartão do modelo mesmo quando a regra decide."""
    e = build_input(record, today)
    return prever.prever_faixa(
        {"idade": e.idade, "sexo_feminino": int(e.sexo == "F"), "imc": e.imc, "pas": e.pas,
         "pad": e.pad, "hba1c": e.hba1c, "has_diagnosticada": int(e.tem_has),
         "dm_diagnosticado": int(e.tem_dm), "anos_dm": e.anos_dm if e.tem_dm else 0.0,
         "insulina": None if e.usa_insulina is None else int(e.usa_insulina)},
        creatinina=None,
    )


def check_alarm(text: str, llm_ids: list[str] | None = None) -> dict:
    return regras.checar_alarme(text, llm_ids)


def tfg(creatinine: float, age: int, sex: str) -> float:
    return regras.calcular_tfg(creatinine, age, sex)


def stage(value: float) -> str:
    return regras.faixa_tfg(value)


def versions() -> dict:
    return {"modelo": prever._carregar().get("versao"), "regras": VERSAO_REGRAS}


def has_screening_gap(last_creatinine: date | None, today: date, has_condition: bool) -> bool:
    return regras.verificar_lacuna(last_creatinine, today, has_condition)["lacuna"]


def is_rapid_decline(drop_per_year: float | None) -> bool:
    return drop_per_year is not None and drop_per_year > regras.QUEDA_RAPIDA_ANO


def tfg_alert_message(value: float | None) -> str | None:
    alert = regras.alerta_tfg(value) if value is not None else None
    return alert["mensagem"] if alert else None


def urgency_guidance() -> str:
    return regras.ORIENTACAO_URGENCIA
