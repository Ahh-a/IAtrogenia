"""
Contratos Pydantic.

Os nomes em camelCase seguem frontend/src/lib/types.ts, para o front consumir a API sem conversão.
"""
from __future__ import annotations

from datetime import date
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

Consent = Literal["pending", "accepted", "declined"]
Decision = Literal["pending", "approved", "edited", "rejected"]
Sender = Literal["patient", "assistant", "system_alert"]
Channel = Literal["web", "whatsapp_waha"]
PriorityBand = Literal["URGENCIA", "ALTA", "MEDIA", "BAIXA"]
Smoking = Literal["nao", "ex-tabagista", "leve", "ativo"]


# ---------------------------------------------------------------- registro persistido
class ClinicalState(BaseModel):
    idade: int
    sexo: Literal["F", "M"]
    has: bool
    dm: bool
    tempoHasAnos: float = 0
    tempoDmAnos: float = 0
    pas: float
    pad: float
    imc: float
    hba1c: float | None = None
    dataHba1c: date | None = None
    dataPa: date | None = None
    tabagista: Smoking = "nao"
    usaInsulina: bool = False
    comorbidadesExtras: list[str] = Field(default_factory=list)
    usoAine: str | None = None


class HistoricCreatinine(BaseModel):
    valorMgDl: float
    data: date


class Exam(BaseModel):
    id: str
    nomeArquivo: str
    imageUrl: str | None = None
    storedFile: str | None = None
    dataExame: date | None = None
    creatininaExtraida: float | None = None
    ureiaMgDl: float | None = None
    potassioMEqL: float | None = None
    glicemiaJejumMgDl: float | None = None
    hba1cPct: float | None = None
    racMgG: float | None = None
    laboratorioFicticio: str = ""
    ubsSolicitante: str | None = None
    confirmadoPorProfissional: bool = False
    confirmadoEm: str | None = None
    fonteExtracao: str = "seed"


class ChatMessage(BaseModel):
    id: str
    sender: Sender
    text: str
    timestamp: str
    attachmentName: str | None = None
    attachmentImageUrl: str | None = None
    viaChannel: Channel | None = None
    fromPatientText: bool = True     # false para legendas geradas pelo sistema (ex.: "enviei a foto")


class DecisionState(BaseModel):
    action: Decision = "pending"
    conduct: str | None = None       # texto aprovado/editado pelo profissional
    basis: str = ""                  # impressão digital da sugestão sobre a qual se decidiu


class Plan(BaseModel):
    enviado: bool = False
    enviadoEm: str | None = None
    resumoSimples: str = ""
    lembretes: list[str] = Field(default_factory=list)
    sinaisAlerta: list[str] = Field(default_factory=list)
    checkInStatus: Literal["waiting", "stable", "worsened"] = "waiting"
    checkInNote: str | None = None


class PatientRecord(BaseModel):
    id: str
    nomeFicticio: str
    perfilSocial: str
    iniciais: str
    cpfMascarado: str
    unidade: str
    consentimento: Consent = "pending"
    clinical: ClinicalState
    creatininaHistorica: HistoricCreatinine | None = None
    medicamentos: list[str] = Field(default_factory=list)
    queixaPrincipal: str = ""
    exame: Exam | None = None
    mensagens: list[ChatMessage] = Field(default_factory=list)
    sinaisLlm: list[str] = Field(default_factory=list)
    relatosEstruturados: list[str] = Field(default_factory=list)
    reabertoPorCheckIn: bool = False
    decisao: DecisionState = Field(default_factory=DecisionState)
    plano: Plan = Field(default_factory=Plan)
    assinaturaRegras: str = ""       # evita registrar o mesmo alerta duas vezes na auditoria


# ---------------------------------------------------------------- requisições
class _Request(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)


class ConsentIn(_Request):
    accept: bool | None = Field(None, description="true aceita, false recusa, null volta a pendente")


class MessageIn(_Request):
    text: str = Field(..., min_length=1, max_length=2000)


class ClinicalPatch(BaseModel):
    """Campo ausente = não muda; hba1c = null apaga. Campos derivados enviados pelo front são ignorados."""
    model_config = ConfigDict(extra="ignore")

    idade: int | None = Field(None, ge=18, le=120)
    sexo: Literal["F", "M"] | None = None
    has: bool | None = None
    dm: bool | None = None
    tempoHasAnos: float | None = Field(None, ge=0, le=100)
    tempoDmAnos: float | None = Field(None, ge=0, le=100)
    pas: float | None = Field(None, ge=50, le=300)
    pad: float | None = Field(None, ge=30, le=200)
    imc: float | None = Field(None, ge=10, le=90)
    hba1c: float | None = Field(None, ge=3, le=20)
    tabagista: Smoking | None = None


class ConfirmExamIn(_Request):
    creatinina: float = Field(..., ge=0.1, le=25, description="mg/dL conferido pelo profissional")
    data_exame: date | None = Field(None, description="obrigatória se a leitura não trouxe a data")


class DecisionIn(_Request):
    action: Literal["approved", "edited", "rejected"]
    conduct_text: str | None = Field(None, max_length=3000)


class PlanContent(_Request):
    resumoSimples: str = Field(..., min_length=1, max_length=1500)
    lembretes: list[str] = Field(default_factory=list, max_length=10)
    sinaisAlerta: list[str] = Field(default_factory=list, max_length=10)


class FinalizeIn(_Request):
    plano: PlanContent | None = Field(None, description="plano revisado pelo profissional (opcional)")


class CheckInIn(_Request):
    status: Literal["stable", "worsened"]
    note: str = Field("", max_length=1000)


# ---------------------------------------------------------------- respostas (types.ts)
class PreviousCreatinine(BaseModel):
    valorMgDl: float
    mesesAtras: int
    dataLabel: str


class ClinicalDataOut(BaseModel):
    idade: int
    sexo: Literal["F", "M"]
    has: bool
    dm: bool
    tempoHasAnos: float
    tempoDmAnos: float
    pas: float
    pad: float
    imc: float
    hba1c: float | None
    tabagista: Smoking
    comorbidadesExtras: list[str]
    mesesSemCreatinina: int | None
    creatininaAnterior: PreviousCreatinine | None
    usoAine: str | None


class ExamOut(BaseModel):
    id: str
    nomeArquivo: str
    imageUrl: str | None
    dataExame: str
    creatininaExtraida: float | None
    ureiaMgDl: float | None
    potassioMEqL: float | None
    glicemiaJejumMgDl: float | None
    hba1cPct: float | None
    racMgG: float | None
    unidade: str = "mg/dL"
    laboratorioFicticio: str
    ubsSolicitante: str | None
    confirmadoPorProfissional: bool
    confirmadoEm: str | None
    fonteExtracao: str


class RedFlag(BaseModel):
    code: str
    label: str
    categoria: Literal["Cardiovascular", "Respiratório", "Neurológico", "Renal/Metabólico"]


class SoapItem(BaseModel):
    texto: str
    origem: Literal["Chat / WhatsApp", "Exame confirmado", "Histórico PEC (sintético)", "Motor de regras"]


class Soap(BaseModel):
    subjetivo: list[SoapItem]
    objetivo: list[SoapItem]
    avaliacao: list[SoapItem]
    planoSugerido: list[SoapItem]


class Factor(BaseModel):
    fator: str
    impacto: Literal["alto", "medio", "baixo"]


class PharmaAlert(BaseModel):
    id: str
    medicamento: str
    severidade: Literal["critico", "alto"]
    titulo: str
    descricao: str


class Evaluation(BaseModel):
    faixaFinal: PriorityBand
    faixaMl: Literal["ALTA", "MEDIA", "BAIXA"]
    topFatoresMl: list[Factor]
    tfgCkdEpi: float | None
    estagioKdigo: str | None
    tfgAnterior: float | None
    estagioAnterior: str | None
    quedaAnualTfg: float | None
    progressaoRapida: bool
    cronicidadeConfirmada: bool
    criterioNefrologia: bool
    alertaTfg: str | None
    alertasFarmacologicos: list[PharmaAlert]
    lacunaRastreio: bool
    redFlagAtivo: RedFlag | None
    motivoPrincipalFila: str
    motivos: list[str]
    fatoresRegistrados: list[str]
    pendencias: list[str]
    avisos: list[str]


class PatientCaseOut(BaseModel):
    id: str
    nomeFicticio: str
    perfilSocial: str
    iniciais: str
    cpfMascarado: str
    unidade: str
    consentimento: Consent
    dadosClinicos: ClinicalDataOut
    medicamentos: list[str]
    queixaPrincipal: str
    examePendente: ExamOut | None
    mensagens: list[ChatMessage]
    redFlagDetectado: RedFlag | None
    reabertoPorCheckIn: bool
    sugestaoEncaminhamento: Literal["PRESENCIAL_UPA", "TELEINTERCONSULTA_NEFRO",
                                    "TELECONSULTA_APS", "ROTINA_UBS"]
    justificativaEncaminhamento: str
    examesSugeridos: list[str]
    decisaoProfissional: Decision
    condutaEditada: str
    soap: Soap
    planoPosConsulta: Plan
    avaliacao: Evaluation
