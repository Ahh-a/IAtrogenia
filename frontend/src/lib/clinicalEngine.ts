import { ClinicalData, EvaluationResult, FactorWeight, PatientCase, PriorityBand } from "./types";

const RED_FLAG_KEYWORDS: { pattern: RegExp; label: string }[] = [
  { pattern: /dor\s+(no\s+)?peito|dor\s+tor[aá]cica/i, label: "Dor torácica intensa" },
  { pattern: /falta\s+de\s+ar\s*(s[uú]bita|forte)?|dispneia\s+aguda|n[aã]o\s+consigo\s+respirar/i, label: "Falta de ar súbita" },
  { pattern: /boca\s+torta|fraqueza\s+de\s+um\s+lado|fala\s+arrastada|d[eé]ficit\s+neurol[oó]gico/i, label: "Déficit neurológico agudo" },
  { pattern: /desmaio|s[ií]ncope|confus[aã]o\s+mental/i, label: "Rebaixamento do nível de consciência / síncope" },
];

/**
 * Equação determinística CKD-EPI 2021 (sem fator raça) — Camada 2 (sem IA).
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

export function detectRedFlagInText(text: string): string | null {
  for (const item of RED_FLAG_KEYWORDS) {
    if (item.pattern.test(text)) {
      return item.label;
    }
  }
  return null;
}

/**
 * Simulação local provisória da Camada 1 (ML tabular) para permitir recálculo ao vivo no front
 * antes da conexão com o endpoint FastAPI + modelo .joblib treinado.
 * RN05: nunca utiliza creatinina nem TFG como entrada.
 */
function estimateMlPriority(dados: ClinicalData): { faixa: "ALTA" | "MEDIA" | "BAIXA"; fatores: FactorWeight[] } {
  const scored: { label: string; score: number }[] = [];

  if (dados.pas >= 150 || dados.pad >= 95) {
    scored.push({ label: `Pressão arterial elevada (${dados.pas}/${dados.pad} mmHg)`, score: 3.2 });
  } else if (dados.pas >= 135 || dados.pad >= 85) {
    scored.push({ label: `Pressão arterial limítrofe (${dados.pas}/${dados.pad} mmHg)`, score: 1.6 });
  }

  if (dados.has && dados.dm) {
    scored.push({
      label: `Associação HAS + DM (${Math.max(dados.tempoHasAnos, dados.tempoDmAnos)} anos de evolução)`,
      score: 3.0,
    });
  } else if (dados.has || dados.dm) {
    scored.push({
      label: dados.has
        ? `Hipertensão arterial (${dados.tempoHasAnos} anos)`
        : `Diabetes mellitus (${dados.tempoDmAnos} anos)`,
      score: 1.8,
    });
  }

  if (dados.idade >= 65) {
    scored.push({ label: `Idade avançada (${dados.idade} anos)`, score: 2.4 });
  } else if (dados.idade >= 55) {
    scored.push({ label: `Faixa etária de risco (${dados.idade} anos)`, score: 1.4 });
  }

  if (dados.hba1c && dados.hba1c >= 8.0) {
    scored.push({ label: `HbA1c descompensada (${dados.hba1c}%)`, score: 2.5 });
  } else if (dados.hba1c && dados.hba1c >= 7.0) {
    scored.push({ label: `HbA1c acima da meta (${dados.hba1c}%)`, score: 1.3 });
  }

  if (dados.imc >= 30) {
    scored.push({ label: `IMC em faixa de obesidade (${dados.imc.toFixed(1)} kg/m²)`, score: 1.5 });
  }

  scored.sort((a, b) => b.score - a.score);
  const total = scored.reduce((acc, item) => acc + item.score, 0);

  const faixa: "ALTA" | "MEDIA" | "BAIXA" = total >= 6.0 ? "ALTA" : total >= 3.2 ? "MEDIA" : "BAIXA";
  const top3: FactorWeight[] = scored.slice(0, 3).map((s) => ({
    fator: s.label,
    impacto: s.score >= 2.4 ? "alto" : s.score >= 1.5 ? "medio" : "baixo",
  }));

  if (top3.length === 0) {
    top3.push({ fator: "Perfil de fatores basais sem descompensação aguda", impacto: "baixo" });
  }

  return { faixa, fatores: top3 };
}

/**
 * Combina Camada 1 (ML) e Camada 2 (Motor Determinístico) respeitando RN01–RN06.
 */
export function evaluatePatientCase(patient: PatientCase): EvaluationResult {
  const ml = estimateMlPriority(patient.dadosClinicos);

  // TFG só é calculada após confirmação humana da creatinina (RF04)
  let tfgCkdEpi: number | null = null;
  let alertaTfg: string | null = null;
  if (patient.examePendente?.confirmadoPorProfissional) {
    tfgCkdEpi = calculateCkdEpi2021(
      patient.examePendente.creatininaExtraida,
      patient.dadosClinicos.idade,
      patient.dadosClinicos.sexo
    );
    if (tfgCkdEpi < 60) {
      alertaTfg = `TFG estimada ${tfgCkdEpi} mL/min/1,73m² (< 60). Alerta de investigação: confirmar com novo exame e avaliar albuminúria (não constitui diagnóstico).`;
    }
  }

  // Lacuna de rastreio (RF06): HAS/DM sem creatinina > 12 meses
  const hasOrDm = patient.dadosClinicos.has || patient.dadosClinicos.dm;
  const lacunaRastreio =
    hasOrDm && !patient.examePendente?.confirmadoPorProfissional && patient.dadosClinicos.mesesSemCreatinina > 12;

  // Árvore de precedência (RN02 e RN03)
  let faixaFinal: PriorityBand = ml.faixa;
  let motivoPrincipalFila = `Priorização ML (${ml.faixa}) · ${ml.fatores[0]?.fator ?? "Avaliação de rotina"}`;

  if (patient.redFlagDetectado) {
    faixaFinal = "URGENCIA";
    motivoPrincipalFila = `BLOQUEIO DE URGÊNCIA · ${patient.redFlagDetectado} (orientar presencial/UPA)`;
  } else if (patient.reabertoPorCheckIn) {
    faixaFinal = "ALTA";
    motivoPrincipalFila = "Reaberto via check-in pós-consulta (relato de piora)";
  } else if (tfgCkdEpi !== null && tfgCkdEpi < 60) {
    faixaFinal = "ALTA";
    motivoPrincipalFila = `TFG ${tfgCkdEpi} (< 60) · Investigação prioritária (confirmar exame + albuminúria)`;
  } else if (lacunaRastreio) {
    if (faixaFinal === "BAIXA") faixaFinal = "MEDIA";
    motivoPrincipalFila = `Rastreio prioritário · Sem creatinina há ${patient.dadosClinicos.mesesSemCreatinina} meses`;
  }

  return {
    faixaFinal,
    faixaMl: ml.faixa,
    topFatoresMl: ml.fatores,
    tfgCkdEpi,
    alertaTfg,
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
