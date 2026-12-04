import {
  ClinicalData,
  EvaluationResult,
  FactorWeight,
  KDIGOStage,
  PatientCase,
  PharmacologicalAlert,
  PriorityBand,
  RedFlagDetection,
} from "./types";

const RED_FLAG_RULES: {
  pattern: RegExp;
  code: string;
  label: string;
  categoria: RedFlagDetection["categoria"];
}[] = [
  {
    pattern: /(aperto|dor)\s+(forte\s+)?(no\s+)?peito|dor\s+tor[aá]cica|bra[cç]o\s+esquerdo|suando\s+frio|sudorese\s+fria/i,
    code: "RED_FLAG_SINDROME_CORONARIANA_DISPNEIA",
    label: "Suspeita de síndrome coronariana aguda / dor torácica",
    categoria: "Cardiovascular",
  },
  {
    pattern: /falta\s+de\s+ar\s*(s[uú]bita|forte|at[eé]\s+sentado|em\s+repouso)?|dispneia\s+aguda|n[aã]o\s+consigo\s+respirar|l[aá]bios\s+arroxead/i,
    code: "RED_FLAG_INSUFICIENCIA_RESPIRATORIA",
    label: "Dispneia aguda / falta de ar em repouso",
    categoria: "Respiratório",
  },
  {
    pattern: /boca\s+torta|fraqueza\s+de\s+um\s+lado|perda\s+s[uú]bita\s+de\s+for[cç]a|fala\s+arrastada|dificuldade\s+s[uú]bita\s+para\s+falar|confus[aã]o\s+mental|convuls[aã]o|desmaio|s[ií]ncope/i,
    code: "RED_FLAG_NEUROLOGICO_AGUDO",
    label: "Déficit neurológico agudo / síncope / convulsão",
    categoria: "Neurológico",
  },
  {
    pattern: /sem\s+urinar|aus[eê]ncia\s+de\s+urina|an[uú]ria|v[oô]mitos\s+incoerc[ií]veis|sangramento\s+intenso|hipoglicemia\s+grave/i,
    code: "RED_FLAG_RENAL_METABOLICO_GRAVE",
    label: "Sinal renal ou metabólico grave (anúria / descompensação aguda)",
    categoria: "Renal/Metabólico",
  },
];

const SCOPE_PRESCRIPTION_PATTERN =
  /receita\s+controlada|aumentar\s+a?\s*dose|mudar\s+a?\s*dose|prescrev[ae]|me\s+passa\s+um\s+rem[eé]dio|posso\s+dobrar\s+a\s+dose/i;

/**
 * Equação determinística exata CKD-EPI 2021 (sem fator de raça) — Camada 2 (sem IA).
 * Validação clínica (2.pdf):
 *  - Mulher, 68a, Cr 1.9 -> 28.4 (G4)
 *  - Mulher, 68a, Cr 1.5 -> 37.7 (G3b)
 *  - Homem, 59a, Cr 1.0  -> 86.7 (G2)
 */
export function calculateCkdEpi2021(creatininaMgDl: number, idade: number, sexo: "F" | "M"): number {
  const kappa = sexo === "F" ? 0.7 : 0.9;
  const alpha = sexo === "F" ? -0.241 : -0.302;
  const sexFactor = sexo === "F" ? 1.012 : 1.0;

  const ratio = creatininaMgDl / kappa;
  const minPart = Math.pow(Math.min(ratio, 1), alpha);
  const maxPart = Math.pow(Math.max(ratio, 1), -1.2);
  const agePart = Math.pow(0.9938, idade);

  return Math.round(142 * minPart * maxPart * agePart * sexFactor * 10) / 10;
}

export function classifyKdigoStage(tfge: number): KDIGOStage {
  if (tfge >= 90) return "G1";
  if (tfge >= 60) return "G2";
  if (tfge >= 45) return "G3a";
  if (tfge >= 30) return "G3b";
  if (tfge >= 15) return "G4";
  return "G5";
}

export function detectRedFlagInText(text: string): RedFlagDetection | null {
  for (const rule of RED_FLAG_RULES) {
    if (rule.pattern.test(text)) {
      return { code: rule.code, label: rule.label, categoria: rule.categoria };
    }
  }
  return null;
}

export function isScopeRefusalRequest(text: string): boolean {
  return SCOPE_PRESCRIPTION_PATTERN.test(text);
}

/**
 * Simulação local provisória da Camada 1 (ML tabular) para recálculo ao vivo antes do .joblib do FastAPI.
 * RN05: NUNCA utiliza creatinina nem TFG como variável de entrada (evita data leakage).
 */
function estimateMlPriority(dados: ClinicalData): { faixa: "ALTA" | "MEDIA" | "BAIXA"; fatores: FactorWeight[] } {
  const scored: { label: string; score: number }[] = [];

  if (dados.has && dados.dm) {
    const maxYears = Math.max(dados.tempoHasAnos, dados.tempoDmAnos);
    scored.push({
      label: `Associação HAS (${dados.tempoHasAnos}a) + DM2 (${dados.tempoDmAnos}a)`,
      score: maxYears >= 15 ? 3.4 : 2.9,
    });
  } else if (dados.has || dados.dm) {
    scored.push({
      label: dados.has
        ? `Hipertensão arterial (${dados.tempoHasAnos} anos)`
        : `Diabetes mellitus tipo 2 (${dados.tempoDmAnos} anos)`,
      score: 1.9,
    });
  }

  if (dados.pas >= 150 || dados.pad >= 95) {
    scored.push({ label: `PA descompensada (${dados.pas}x${dados.pad} mmHg)`, score: 3.1 });
  } else if (dados.pas >= 135 || dados.pad >= 85) {
    scored.push({ label: `PA acima da meta (${dados.pas}x${dados.pad} mmHg)`, score: 1.6 });
  }

  if (dados.hba1c && dados.hba1c >= 8.0) {
    scored.push({ label: `Descontrole glicêmico (HbA1c ${dados.hba1c.toFixed(1)}%)`, score: 2.7 });
  } else if (dados.hba1c && dados.hba1c >= 7.0) {
    scored.push({ label: `HbA1c acima da meta (${dados.hba1c.toFixed(1)}%)`, score: 1.4 });
  }

  if (dados.idade >= 65) {
    scored.push({ label: `Idade avançada (${dados.idade} anos)`, score: 2.4 });
  } else if (dados.idade >= 55) {
    scored.push({ label: `Faixa etária de risco (${dados.idade} anos)`, score: 1.6 });
  }

  if (dados.imc >= 30) {
    scored.push({ label: `Obesidade grau I+ (IMC ${dados.imc.toFixed(1)} kg/m²)`, score: 1.8 });
  } else if (dados.imc >= 27) {
    scored.push({ label: `Sobrepeso (IMC ${dados.imc.toFixed(1)} kg/m²)`, score: 1.0 });
  }

  if (dados.tabagista === "ativo" || dados.tabagista === "leve") {
    scored.push({ label: `Tabagismo (${dados.tabagista})`, score: 1.2 });
  }

  scored.sort((a, b) => b.score - a.score);
  const total = scored.reduce((acc, item) => acc + item.score, 0);

  const faixa: "ALTA" | "MEDIA" | "BAIXA" = total >= 6.5 ? "ALTA" : total >= 3.5 ? "MEDIA" : "BAIXA";
  const top3: FactorWeight[] = scored.slice(0, 3).map((s) => ({
    fator: s.label,
    impacto: s.score >= 2.4 ? "alto" : s.score >= 1.5 ? "medio" : "baixo",
  }));

  if (top3.length === 0) {
    top3.push({ fator: "Fatores basais sem descompensação aguda", impacto: "baixo" });
  }

  return { faixa, fatores: top3 };
}

/**
 * Regras determinísticas de segurança farmacológica (KDIGO / PCDT MS) — Camada 2.
 */
function detectPharmacologicalAlerts(
  patient: PatientCase,
  tfgAtual: number | null,
  potassio?: number
): PharmacologicalAlert[] {
  const alerts: PharmacologicalAlert[] = [];
  const medsText = patient.medicamentos.join(" ").toLowerCase();
  const usesMetformin = medsText.includes("metformina");
  const usesAine = Boolean(patient.dadosClinicos.usoAine) || /ibuprofeno|diclofenaco|nimesulida|aine/i.test(medsText);

  if (tfgAtual !== null && tfgAtual < 30 && usesMetformin) {
    alerts.push({
      id: "farm-metformina",
      medicamento: "Metformina 850 mg (3x/dia)",
      severidade: "critico",
      titulo: "Revisar / suspender Metformina (TFGe < 30)",
      descricao:
        "Contraindicada em TFGe < 30 mL/min/1,73m² por risco de acidose lática. Avaliar ajuste/substituição terapêutica pelo médico.",
    });
  }

  if (usesAine && (tfgAtual === null || tfgAtual < 60)) {
    alerts.push({
      id: "farm-aine",
      medicamento: patient.dadosClinicos.usoAine ?? "AINE (Ibuprofeno)",
      severidade: "critico",
      titulo: "Suspender AINE nefrotóxico (Ibuprofeno)",
      descricao:
        "Uso por conta própria de anti-inflamatório não esteroidal agrava lesão renal e piora controle pressórico/potássio.",
    });
  }

  if (potassio !== undefined && potassio >= 5.2) {
    alerts.push({
      id: "farm-potassio",
      medicamento: `Potássio sérico ${potassio.toFixed(1)} mEq/L`,
      severidade: potassio >= 5.5 ? "critico" : "alto",
      titulo:
        potassio >= 5.5
          ? "Hipercalemia (K+ ≥ 5,5 mEq/L) — critério de alerta alto"
          : "Potássio acima da referência (5,3 mEq/L) em uso de BRA",
      descricao:
        "Monitorar hipercalemia associada à Losartana + AINE + queda de TFGe; avaliar repetição sérica e ajuste pelo médico.",
    });
  }

  return alerts;
}

/**
 * Avalia paciente integrando Camada 1 (ML) e Camada 2 (Motor Determinístico) conforme RN01–RN06 e KDIGO/MS.
 */
export function evaluatePatientCase(patient: PatientCase): EvaluationResult {
  const ml = estimateMlPriority(patient.dadosClinicos);

  // TFGe anterior registrada no PEC (se houver)
  let tfgAnterior: number | null = null;
  let estagioAnterior: KDIGOStage | null = null;
  if (patient.dadosClinicos.creatininaAnterior) {
    tfgAnterior = calculateCkdEpi2021(
      patient.dadosClinicos.creatininaAnterior.valorMgDl,
      patient.dadosClinicos.idade,
      patient.dadosClinicos.sexo
    );
    estagioAnterior = classifyKdigoStage(tfgAnterior);
  }

  // TFGe atual só entra após confirmação humana do valor lido da foto (RF04)
  let tfgCkdEpi: number | null = null;
  let estagioKdigo: KDIGOStage | null = null;
  let quedaAnualTfg: number | null = null;
  let progressaoRapida = false;
  let cronicidadeConfirmada = false;
  let criterioNefrologia = false;
  let alertaTfg: string | null = null;

  if (patient.examePendente?.confirmadoPorProfissional) {
    tfgCkdEpi = calculateCkdEpi2021(
      patient.examePendente.creatininaExtraida,
      patient.dadosClinicos.idade,
      patient.dadosClinicos.sexo
    );
    estagioKdigo = classifyKdigoStage(tfgCkdEpi);

    if (tfgAnterior !== null && patient.dadosClinicos.creatininaAnterior) {
      const meses = Math.max(patient.dadosClinicos.creatininaAnterior.mesesAtras, 1);
      const delta = tfgAnterior - tfgCkdEpi;
      quedaAnualTfg = Math.round((delta * (12 / meses)) * 10) / 10;
      cronicidadeConfirmada = meses >= 3 && tfgAnterior < 60 && tfgCkdEpi < 60;
      progressaoRapida = quedaAnualTfg > 5;
    }

    const potassioAlto = (patient.examePendente.potassioMEqL ?? 0) >= 5.5;
    const racAlta = (patient.examePendente.racMgG ?? 0) >= 300;
    criterioNefrologia = tfgCkdEpi < 30 || progressaoRapida || potassioAlto || racAlta;

    if (tfgCkdEpi < 30) {
      alertaTfg = `TFGe ${tfgCkdEpi} mL/min/1,73m² (Estágio ${estagioKdigo} · < 30). Critério formal MS/PCDT para Teleinterconsulta com Nefrologia${
        cronicidadeConfirmada ? " · Cronicidade (> 3m) e progressão rápida detectadas" : ""
      }. Investigar/confirmar com avaliação médica.`;
    } else if (tfgCkdEpi < 60) {
      alertaTfg = `TFGe ${tfgCkdEpi} mL/min/1,73m² (Estágio ${estagioKdigo} · < 60). Alerta de investigação: confirmar com novo exame e avaliar albuminúria (RAC). Não constitui diagnóstico autônomo.`;
    }
  }

  const alertasFarmacologicos = detectPharmacologicalAlerts(
    patient,
    tfgCkdEpi ?? tfgAnterior,
    patient.examePendente?.confirmadoPorProfissional ? patient.examePendente.potassioMEqL : undefined
  );

  // Lacuna de rastreio (RF06): HAS e/ou DM2 sem creatinina sérica ou RAC > 12 meses
  const hasOrDm = patient.dadosClinicos.has || patient.dadosClinicos.dm;
  const lacunaRastreio =
    hasOrDm && !patient.examePendente?.confirmadoPorProfissional && patient.dadosClinicos.mesesSemCreatinina > 12;

  // Árvore de precedência (RN02 e RN03)
  let faixaFinal: PriorityBand = ml.faixa;
  let motivoPrincipalFila = `Priorização ML (${ml.faixa}) · ${ml.fatores[0]?.fator ?? "Avaliação de rotina"}`;

  if (patient.redFlagDetectado) {
    faixaFinal = "URGENCIA";
    motivoPrincipalFila = `BLOQUEIO DE URGÊNCIA · ${patient.redFlagDetectado.label} (${patient.redFlagDetectado.code})`;
  } else if (patient.reabertoPorCheckIn) {
    faixaFinal = "ALTA";
    motivoPrincipalFila = "Reaberto via check-in pós-consulta (relato de piora)";
  } else if (criterioNefrologia && tfgCkdEpi !== null) {
    faixaFinal = "ALTA";
    motivoPrincipalFila = `TFGe ${tfgCkdEpi} (${estagioKdigo}) · Critério Nefrologia + ${alertasFarmacologicos.length} alertas farmacológicos`;
  } else if (tfgCkdEpi !== null && tfgCkdEpi < 60) {
    faixaFinal = "ALTA";
    motivoPrincipalFila = `TFGe ${tfgCkdEpi} (${estagioKdigo}) · Investigação prioritária (confirmar exame + RAC)`;
  } else if (lacunaRastreio) {
    if (faixaFinal === "BAIXA") faixaFinal = "MEDIA";
    motivoPrincipalFila = `Rastreio prioritário · Sem creatinina/RAC há ${patient.dadosClinicos.mesesSemCreatinina} meses (> 12m)`;
  }

  return {
    faixaFinal,
    faixaMl: ml.faixa,
    topFatoresMl: ml.fatores,
    tfgCkdEpi,
    estagioKdigo,
    tfgAnterior,
    estagioAnterior,
    quedaAnualTfg,
    progressaoRapida,
    cronicidadeConfirmada,
    criterioNefrologia,
    alertaTfg,
    alertasFarmacologicos,
    lacunaRastreio,
    redFlagAtivo: patient.redFlagDetectado,
    motivoPrincipalFila,
  };
}

export function priorityRank(band: PriorityBand, reopened: boolean): number {
  if (band === "URGENCIA") return 0;
  if (reopened) return 1;
  if (band === "ALTA") return 2;
  if (band === "MEDIA") return 3;
  return 4;
}
