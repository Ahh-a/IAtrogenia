export type PriorityBand = "URGENCIA" | "ALTA" | "MEDIA" | "BAIXA";

export type KDIGOStage = "G1" | "G2" | "G3a" | "G3b" | "G4" | "G5";

export type ConsentStatus = "pending" | "accepted" | "declined";

export type ReferralType =
  | "PRESENCIAL_UPA"
  | "TELEINTERCONSULTA_NEFRO"
  | "TELECONSULTA_APS"
  | "ROTINA_UBS";

export type DecisionAction = "pending" | "approved" | "edited" | "rejected";

export interface PreviousCreatinine {
  valorMgDl: number;
  mesesAtras: number;
  dataLabel: string;
}

export interface ClinicalData {
  idade: number;
  sexo: "F" | "M";
  has: boolean;
  dm: boolean;
  tempoHasAnos: number;
  tempoDmAnos: number;
  pas: number; // Pressão arterial sistólica (mmHg)
  pad: number; // Pressão arterial diastólica (mmHg)
  imc: number;
  hba1c?: number;
  tabagista?: "nao" | "ex-tabagista" | "leve" | "ativo";
  comorbidadesExtras?: string[];
  mesesSemCreatinina: number;
  creatininaAnterior?: PreviousCreatinine;
  usoAine?: string; // Ex.: Ibuprofeno 600 mg por conta própria
}

export interface LabExamUpload {
  id: string;
  nomeArquivo: string;
  imageUrl?: string;
  dataExame: string;
  creatininaExtraida: number;
  ureiaMgDl?: number;
  potassioMEqL?: number;
  glicemiaJejumMgDl?: number;
  hba1cPct?: number;
  racMgG?: number;
  unidade: string;
  laboratorioFicticio: string;
  ubsSolicitante?: string;
  confirmadoPorProfissional: boolean;
  confirmadoEm?: string;
}

export interface ChatMessage {
  id: string;
  sender: "patient" | "assistant" | "system_alert";
  text: string;
  timestamp: string;
  attachmentName?: string;
  attachmentImageUrl?: string;
  viaChannel?: "web" | "whatsapp_waha";
}

export interface FactorWeight {
  fator: string;
  impacto: "alto" | "medio" | "baixo";
}

export interface PharmacologicalAlert {
  id: string;
  medicamento: string;
  severidade: "critico" | "alto";
  titulo: string;
  descricao: string;
}

export interface RedFlagDetection {
  code: string;
  label: string;
  categoria: "Cardiovascular" | "Respiratório" | "Neurológico" | "Renal/Metabólico";
}

export interface SoapItem {
  texto: string;
  origem: "Chat / WhatsApp" | "Exame confirmado" | "Histórico PEC (sintético)" | "Motor de regras";
}

export interface SoapSummary {
  subjetivo: SoapItem[];
  objetivo: SoapItem[];
  avaliacao: SoapItem[];
  planoSugerido: SoapItem[];
}

export interface PostConsultPlan {
  enviado: boolean;
  enviadoEm?: string;
  resumoSimples: string;
  lembretes: string[];
  sinaisAlerta: string[];
  checkInStatus: "waiting" | "stable" | "worsened";
  checkInNote?: string;
}

export interface PatientCase {
  id: string;
  nomeFicticio: string;
  perfilSocial: string;
  iniciais: string;
  cpfMascarado: string;
  unidade: string;
  consentimento: ConsentStatus;
  dadosClinicos: ClinicalData;
  medicamentos: string[];
  queixaPrincipal: string;
  examePendente?: LabExamUpload;
  mensagens: ChatMessage[];
  redFlagDetectado: RedFlagDetection | null;
  reabertoPorCheckIn: boolean;
  sugestaoEncaminhamento: ReferralType;
  justificativaEncaminhamento: string;
  examesSugeridos?: string[];
  decisaoProfissional: DecisionAction;
  condutaEditada: string;
  soap: SoapSummary;
  planoPosConsulta: PostConsultPlan;
}

export interface EvaluationResult {
  faixaFinal: PriorityBand;
  faixaMl: "ALTA" | "MEDIA" | "BAIXA";
  topFatoresMl: FactorWeight[];
  tfgCkdEpi: number | null;
  estagioKdigo: KDIGOStage | null;
  tfgAnterior: number | null;
  estagioAnterior: KDIGOStage | null;
  quedaAnualTfg: number | null;
  progressaoRapida: boolean;
  cronicidadeConfirmada: boolean;
  criterioNefrologia: boolean;
  alertaTfg: string | null;
  alertasFarmacologicos: PharmacologicalAlert[];
  lacunaRastreio: boolean;
  redFlagAtivo: RedFlagDetection | null;
  motivoPrincipalFila: string;
}

export interface AuditEvent {
  id: string;
  timestamp: string;
  pacienteNome: string;
  ator: "Paciente" | "Profissional" | "IA · ML Tabular" | "IA · Motor de Regras" | "IA · LLM";
  acao: string;
  detalhe: string;
  ruleCode?: string;
  severidade: "info" | "warning" | "critical" | "success";
}
