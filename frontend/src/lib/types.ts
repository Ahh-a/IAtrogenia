export type PriorityBand = "URGENCIA" | "ALTA" | "MEDIA" | "BAIXA";

export type ConsentStatus = "pending" | "accepted" | "declined";

export type ReferralType =
  | "PRESENCIAL_UPA"
  | "TELEINTERCONSULTA_NEFRO"
  | "TELECONSULTA_APS"
  | "ROTINA_UBS";

export type DecisionAction = "pending" | "approved" | "edited" | "rejected";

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
  mesesSemCreatinina: number;
}

export interface LabExamUpload {
  id: string;
  nomeArquivo: string;
  dataExame: string;
  creatininaExtraida: number;
  unidade: string;
  laboratorioFicticio: string;
  confirmadoPorProfissional: boolean;
  confirmadoEm?: string;
}

export interface ChatMessage {
  id: string;
  sender: "patient" | "assistant" | "system_alert";
  text: string;
  timestamp: string;
  attachmentName?: string;
}

export interface FactorWeight {
  fator: string;
  impacto: "alto" | "medio" | "baixo";
}

export interface SoapItem {
  texto: string;
  origem: "Chat do paciente" | "Exame confirmado" | "Histórico sintético" | "Motor de regras";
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
  iniciais: string;
  cpfMascarado: string;
  unidade: string;
  consentimento: ConsentStatus;
  dadosClinicos: ClinicalData;
  medicamentos: string[];
  queixaPrincipal: string;
  examePendente?: LabExamUpload;
  mensagens: ChatMessage[];
  redFlagDetectado: string | null;
  reabertoPorCheckIn: boolean;
  sugestaoEncaminhamento: ReferralType;
  justificativaEncaminhamento: string;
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
  alertaTfg: string | null;
  lacunaRastreio: boolean;
  redFlagAtivo: string | null;
  motivoPrincipalFila: string;
}

export interface AuditEvent {
  id: string;
  timestamp: string;
  pacienteNome: string;
  ator: "Paciente" | "Profissional" | "IA · ML Tabular" | "IA · Motor de Regras" | "IA · LLM";
  acao: string;
  detalhe: string;
  severidade: "info" | "warning" | "critical" | "success";
}
