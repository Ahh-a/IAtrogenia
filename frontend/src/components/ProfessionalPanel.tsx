"use client";

import { useState } from "react";
import {
  Activity,
  AlertOctagon,
  AlertTriangle,
  Check,
  CheckCircle2,
  ClipboardList,
  Edit3,
  FileCheck2,
  FileText,
  History,
  Send,
  Shield,
  Sliders,
  Sparkles,
  UserCheck,
  Video,
  X,
} from "lucide-react";
import { evaluatePatientCase, priorityRank } from "@/lib/clinicalEngine";
import { AuditEvent, ClinicalData, DecisionAction, PatientCase, PriorityBand, ReferralType } from "@/lib/types";

interface ProfessionalPanelProps {
  patients: PatientCase[];
  selectedPatientId: string;
  auditLog: AuditEvent[];
  onSelectPatient: (patientId: string) => void;
  onUpdateClinicalData: (patientId: string, updated: ClinicalData) => void;
  onConfirmExam: (patientId: string, confirmedValue: number) => void;
  onDecideSuggestion: (patientId: string, action: DecisionAction, editedPlan?: string) => void;
  onFinalizeAndSendPlan: (patientId: string, conduta: string) => void;
}

const PRIORITY_STYLES: Record<PriorityBand, string> = {
  URGENCIA: "bg-rose-600 text-white border-rose-700",
  ALTA: "bg-orange-100 text-orange-900 border-orange-300",
  MEDIA: "bg-amber-100 text-amber-900 border-amber-300",
  BAIXA: "bg-emerald-100 text-emerald-900 border-emerald-300",
};

const REFERRAL_LABELS: Record<ReferralType, string> = {
  PRESENCIAL_UPA: "Atendimento Presencial / UPA (Urgência)",
  TELEINTERCONSULTA_NEFRO: "Teleinterconsulta com Nefrologia",
  TELECONSULTA_APS: "Teleconsulta na Atenção Primária (UBS)",
  ROTINA_UBS: "Acompanhamento de Rotina na UBS",
};

export function ProfessionalPanel({
  patients,
  selectedPatientId,
  auditLog,
  onSelectPatient,
  onUpdateClinicalData,
  onConfirmExam,
  onDecideSuggestion,
  onFinalizeAndSendPlan,
}: ProfessionalPanelProps) {
  const [activeTab, setActiveTab] = useState<"triagem" | "teleconsulta" | "auditoria">("triagem");
  const [examInputOverride, setExamInputOverride] = useState<string>("");
  const [isEditingConduct, setIsEditingConduct] = useState(false);
  const [draftConduct, setDraftConduct] = useState("");

  // Ordenação automática da fila por prioridade + reabertura (RF09)
  const evaluatedList = patients
    .map((p) => ({ patient: p, evalResult: evaluatePatientCase(p) }))
    .sort((a, b) => {
      const rankDiff =
        priorityRank(a.evalResult.faixaFinal, a.patient.reabertoPorCheckIn) -
        priorityRank(b.evalResult.faixaFinal, b.patient.reabertoPorCheckIn);
      if (rankDiff !== 0) return rankDiff;
      return b.patient.dadosClinicos.idade - a.patient.dadosClinicos.idade;
    });

  const currentEntry = evaluatedList.find((e) => e.patient.id === selectedPatientId) ?? evaluatedList[0];
  const patient = currentEntry.patient;
  const evalResult = currentEntry.evalResult;

  function handleFieldChange<K extends keyof ClinicalData>(key: K, value: ClinicalData[K]) {
    onUpdateClinicalData(patient.id, {
      ...patient.dadosClinicos,
      [key]: value,
    });
  }

  return (
    <div className="max-w-7xl mx-auto px-4 py-5">
      {/* Sub-header institucional (RNF08: inspirado no PEC) */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 bg-sky-950 text-white px-5 py-3 rounded-2xl shadow-sm">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-sky-800 border border-sky-700 flex items-center justify-center">
            <Activity className="w-5 h-5 text-sky-200" />
          </div>
          <div>
            <h2 className="font-bold text-sm sm:text-base">Painel do Profissional · Interface inspirada no PEC</h2>
            <p className="text-xs text-sky-200">
              Atenção Primária à Saúde (e-SUS APS · Protótipo) · Profissional no centro de todas as decisões clínicas
            </p>
          </div>
        </div>
        <span className="text-[11px] bg-sky-900 border border-sky-700 px-3 py-1 rounded-full text-sky-100">
          3 Camadas: ML Tabular + Regras Determinísticas + LLM
        </span>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Coluna Esquerda: Fila Priorizada (RF09) */}
        <aside className="lg:col-span-4 space-y-3">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <h3 className="font-bold text-sm text-slate-800 flex items-center gap-2">
                <ClipboardList className="w-4 h-4 text-sky-700" />
                Fila Priorizada ({evaluatedList.length})
              </h3>
              <span className="text-[11px] text-slate-500">Ordenação explicável</span>
            </div>

            <div className="divide-y divide-slate-100">
              {evaluatedList.map(({ patient: p, evalResult: ev }) => {
                const isSelected = p.id === patient.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      onSelectPatient(p.id);
                      setExamInputOverride("");
                      setIsEditingConduct(false);
                    }}
                    className={`w-full text-left p-4 transition cursor-pointer ${
                      isSelected ? "bg-sky-50/90 border-l-4 border-l-sky-700" : "hover:bg-slate-50"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2 mb-1.5">
                      <div>
                        <p className="font-bold text-sm text-slate-900">{p.nomeFicticio}</p>
                        <p className="text-xs text-slate-500">
                          {p.dadosClinicos.idade} anos · {p.dadosClinicos.sexo === "F" ? "Feminino" : "Masculino"} ·{" "}
                          {p.cpfMascarado}
                        </p>
                      </div>
                      <span
                        className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full border shrink-0 ${
                          PRIORITY_STYLES[ev.faixaFinal]
                        }`}
                      >
                        {ev.faixaFinal}
                      </span>
                    </div>

                    <p className="text-xs text-slate-700 leading-snug bg-white/80 rounded-lg p-2 border border-slate-200/80">
                      {ev.motivoPrincipalFila}
                    </p>

                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {p.reabertoPorCheckIn && (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-rose-100 text-rose-800">
                          REABERTO NO CHECK-IN
                        </span>
                      )}
                      {p.examePendente && !p.examePendente.confirmadoPorProfissional && (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-indigo-100 text-indigo-800">
                          EXAME AGUARDANDO CONFERÊNCIA
                        </span>
                      )}
                      {p.planoPosConsulta.enviado && (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-100 text-emerald-800">
                          PLANO ENVIADO
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </aside>

        {/* Coluna Direita: Prontuário & Abas */}
        <section className="lg:col-span-8 space-y-4">
          {/* Cabeçalho do paciente + Abas */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="p-5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2.5">
                  <h3 className="text-lg font-bold text-slate-900">{patient.nomeFicticio}</h3>
                  <span
                    className={`text-xs font-bold px-2.5 py-0.5 rounded-full border ${
                      PRIORITY_STYLES[evalResult.faixaFinal]
                    }`}
                  >
                    Prioridade: {evalResult.faixaFinal}
                  </span>
                </div>
                <p className="text-xs text-slate-500 mt-0.5">
                  {patient.unidade} · Medicações: {patient.medicamentos.join(" · ")}
                </p>
              </div>

              {/* Abas */}
              <div className="flex bg-slate-100 p-1 rounded-xl gap-1">
                <button
                  type="button"
                  onClick={() => setActiveTab("triagem")}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition ${
                    activeTab === "triagem" ? "bg-white text-sky-900 shadow-sm" : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  <Sliders className="w-3.5 h-3.5" />
                  Triagem & IA
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab("teleconsulta")}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition ${
                    activeTab === "teleconsulta"
                      ? "bg-white text-sky-900 shadow-sm"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  <Video className="w-3.5 h-3.5" />
                  SOAP & Teleconsulta
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab("auditoria")}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition ${
                    activeTab === "auditoria"
                      ? "bg-white text-sky-900 shadow-sm"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  <History className="w-3.5 h-3.5" />
                  Auditoria ({auditLog.length})
                </button>
              </div>
            </div>

            {/* Banner de bloqueio de urgência (RF07 / RN03) */}
            {evalResult.redFlagAtivo && (
              <div className="mx-5 mt-5 p-4 rounded-xl bg-rose-50 border-2 border-rose-300 flex items-start gap-3">
                <AlertOctagon className="w-6 h-6 text-rose-600 shrink-0 mt-0.5" />
                <div className="text-sm text-rose-950">
                  <p className="font-bold">Bloqueio de Urgência Ativado (Camada 2 · Regra Determinística RN03)</p>
                  <p className="text-xs mt-0.5">
                    Sinal de alarme detectado: <strong>{evalResult.redFlagAtivo}</strong>. Teleconsulta de rotina
                    bloqueada. Paciente orientado a atendimento presencial / UPA. Evento registrado em auditoria.
                  </p>
                </div>
              </div>
            )}

            {/* ABA 1: TRIAGEM, EXAME E RECÁLCULO AO VIVO */}
            {activeTab === "triagem" && (
              <div className="p-5 space-y-5">
                {/* RF04: Conferência lado a lado da foto de exame */}
                {patient.examePendente && (
                  <div className="rounded-2xl border-2 border-indigo-200 bg-indigo-50/40 p-4 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <h4 className="font-bold text-sm text-indigo-950 flex items-center gap-2">
                        <FileCheck2 className="w-4 h-4 text-indigo-700" />
                        Conferência Humana de Exame Anexado (RF04)
                      </h4>
                      {patient.examePendente.confirmadoPorProfissional ? (
                        <span className="text-xs font-bold px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800 flex items-center gap-1">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Confirmado às {patient.examePendente.confirmadoEm}
                        </span>
                      ) : (
                        <span className="text-xs font-bold px-2.5 py-1 rounded-full bg-amber-100 text-amber-900">
                          Aguardando confirmação do profissional
                        </span>
                      )}
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-center">
                      {/* Simulação visual do laudo fictício ao lado do valor lido */}
                      <div className="bg-white rounded-xl border border-slate-300 p-4 font-mono text-xs text-slate-800 shadow-inner">
                        <div className="border-b border-slate-200 pb-2 mb-2 flex justify-between text-[11px] text-slate-500">
                          <span>{patient.examePendente.laboratorioFicticio}</span>
                          <span>{patient.examePendente.dataExame}</span>
                        </div>
                        <p className="text-[11px] text-slate-500">PACIENTE: {patient.nomeFicticio}</p>
                        <div className="mt-3 p-2.5 bg-amber-50 border border-amber-200 rounded-lg">
                          <p className="font-bold text-slate-900">CREATININA SÉRICA (Método Cinético)</p>
                          <p className="text-base font-extrabold text-rose-700 mt-1">
                            Resultado: {patient.examePendente.creatininaExtraida.toFixed(2)}{" "}
                            {patient.examePendente.unidade}
                          </p>
                          <p className="text-[10px] text-slate-500 mt-1">VR Feminino: 0,60 a 1,10 mg/dL</p>
                        </div>
                      </div>

                      {/* Painel de confirmação */}
                      <div className="space-y-3">
                        <p className="text-xs text-slate-600 leading-relaxed">
                          O LLM extraiu o valor abaixo da imagem enviada pelo paciente. Por segurança, a fórmula{" "}
                          <strong>CKD-EPI 2021</strong> só é executada após sua confirmação:
                        </p>
                        <div className="flex items-center gap-2">
                          <label className="text-xs font-semibold text-slate-700">Creatinina (mg/dL):</label>
                          <input
                            type="number"
                            step="0.05"
                            value={
                              examInputOverride !== ""
                                ? examInputOverride
                                : patient.examePendente.creatininaExtraida.toString()
                            }
                            onChange={(e) => setExamInputOverride(e.target.value)}
                            className="w-28 px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-sm font-bold text-slate-900"
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            const parsed = parseFloat(
                              examInputOverride !== ""
                                ? examInputOverride
                                : patient.examePendente!.creatininaExtraida.toString()
                            );
                            if (!Number.isNaN(parsed) && parsed > 0) {
                              onConfirmExam(patient.id, parsed);
                            }
                          }}
                          className="w-full py-2.5 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center justify-center gap-2 cursor-pointer"
                        >
                          <UserCheck className="w-4 h-4" />
                          {patient.examePendente.confirmadoPorProfissional
                            ? "Atualizar valor confirmado e recalcular TFG"
                            : "Confirmar valor lido e calcular TFG (CKD-EPI 2021)"}
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {/* Resultados das Camadas 1 (ML) e 2 (Motor Determinístico) lado a lado */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {/* Camada 1: ML Tabular Explicável */}
                  <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <h4 className="font-bold text-xs uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
                        <Sparkles className="w-4 h-4 text-sky-600" />
                        Camada 1 · Modelo Preditivo (ML)
                      </h4>
                      <span
                        className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full border ${
                          PRIORITY_STYLES[evalResult.faixaMl]
                        }`}
                      >
                        Faixa {evalResult.faixaMl}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500">
                      Usa apenas fatores clínicos basais (sem creatinina/TFG — RN05). Top 3 fatores de peso:
                    </p>
                    <ul className="space-y-2">
                      {evalResult.topFatoresMl.map((f, idx) => (
                        <li
                          key={idx}
                          className="text-xs bg-white p-2.5 rounded-xl border border-slate-200 flex items-center justify-between gap-2"
                        >
                          <span className="font-medium text-slate-800">{f.fator}</span>
                          <span
                            className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded ${
                              f.impacto === "alto"
                                ? "bg-orange-100 text-orange-800"
                                : f.impacto === "medio"
                                ? "bg-amber-100 text-amber-800"
                                : "bg-slate-100 text-slate-600"
                            }`}
                          >
                            peso {f.impacto}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  {/* Camada 2: Motor de Regras Determinístico */}
                  <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
                    <h4 className="font-bold text-xs uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
                      <Shield className="w-4 h-4 text-teal-700" />
                      Camada 2 · Motor de Regras (Sem IA)
                    </h4>

                    <div className="space-y-2.5 text-xs">
                      <div className="bg-white p-3 rounded-xl border border-slate-200">
                        <p className="text-slate-500 font-semibold mb-1">TFG Estimada (CKD-EPI 2021)</p>
                        {evalResult.tfgCkdEpi !== null ? (
                          <div>
                            <p className="text-xl font-extrabold text-slate-900">
                              {evalResult.tfgCkdEpi} <span className="text-xs font-normal">mL/min/1,73m²</span>
                            </p>
                            {evalResult.alertaTfg && (
                              <p className="mt-1.5 text-xs text-orange-900 bg-orange-50 border border-orange-200 rounded-lg p-2 font-medium">
                                ⚠️ {evalResult.alertaTfg}
                              </p>
                            )}
                          </div>
                        ) : (
                          <p className="text-slate-600">
                            {patient.examePendente
                              ? "Aguardando confirmação humana do laudo anexado."
                              : "Sem exame de creatinina confirmado no momento."}
                          </p>
                        )}
                      </div>

                      {evalResult.lacunaRastreio && (
                        <div className="bg-amber-50 border border-amber-300 rounded-xl p-3 text-amber-950">
                          <p className="font-bold flex items-center gap-1.5">
                            <AlertTriangle className="w-4 h-4 text-amber-700" />
                            Rastreio Prioritário (Lacuna &gt; 12 meses)
                          </p>
                          <p className="mt-1">
                            Paciente com HAS/DM sem creatinina há{" "}
                            <strong>{patient.dadosClinicos.mesesSemCreatinina} meses</strong>. Sugerir solicitação de
                            exames na teleconsulta.
                          </p>
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* Formulário interativo para recálculo ao vivo (RF08 / Critério de aceite 2) */}
                <div className="rounded-2xl border border-slate-200 p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <h4 className="font-bold text-sm text-slate-800">
                      Dados Clínicos (edite para testar recálculo ao vivo)
                    </h4>
                    <span className="text-[11px] text-sky-700 font-medium">Atualiza ML + CKD-EPI em tempo real</span>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                    <label className="space-y-1">
                      <span className="text-slate-600 font-semibold">Idade (anos)</span>
                      <input
                        type="number"
                        value={patient.dadosClinicos.idade}
                        onChange={(e) => handleFieldChange("idade", Number(e.target.value) || 0)}
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 font-semibold"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-slate-600 font-semibold">PA Sistólica (mmHg)</span>
                      <input
                        type="number"
                        value={patient.dadosClinicos.pas}
                        onChange={(e) => handleFieldChange("pas", Number(e.target.value) || 0)}
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 font-semibold"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-slate-600 font-semibold">PA Diastólica (mmHg)</span>
                      <input
                        type="number"
                        value={patient.dadosClinicos.pad}
                        onChange={(e) => handleFieldChange("pad", Number(e.target.value) || 0)}
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 font-semibold"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-slate-600 font-semibold">IMC (kg/m²)</span>
                      <input
                        type="number"
                        step="0.1"
                        value={patient.dadosClinicos.imc}
                        onChange={(e) => handleFieldChange("imc", Number(e.target.value) || 0)}
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 font-semibold"
                      />
                    </label>
                  </div>
                </div>
              </div>
            )}

            {/* ABA 2: RESUMO SOAP + TELECONSULTA + DECISÃO HUMANA */}
            {activeTab === "teleconsulta" && (
              <div className="p-5 space-y-5">
                {/* Sala simulada de Teleconsulta (RF12) */}
                <div className="rounded-2xl bg-slate-900 text-white p-4 flex flex-wrap items-center justify-between gap-4">
                  <div className="flex items-center gap-3">
                    <div className="w-11 h-11 rounded-full bg-teal-500/20 border border-teal-400/40 flex items-center justify-center">
                      <Video className="w-5 h-5 text-teal-300" />
                    </div>
                    <div>
                      <p className="text-xs uppercase tracking-wider text-teal-300 font-bold">
                        {evalResult.redFlagAtivo ? "Teleconsulta Bloqueada (Urgência)" : "Sala de Teleconsulta (Simulada)"}
                      </p>
                      <p className="font-semibold text-sm">{patient.nomeFicticio}</p>
                    </div>
                  </div>
                  <span
                    className={`text-xs px-3 py-1 rounded-full font-semibold ${
                      evalResult.redFlagAtivo
                        ? "bg-rose-600 text-white"
                        : "bg-emerald-500/20 text-emerald-300 border border-emerald-500/40"
                    }`}
                  >
                    {evalResult.redFlagAtivo ? "Encaminhamento presencial obrigatório" : "● Prontuário sincronizado"}
                  </span>
                </div>

                {/* RF10: Resumo SOAP rastreável à origem */}
                <div className="space-y-3">
                  <h4 className="font-bold text-sm text-slate-800 flex items-center gap-2">
                    <FileText className="w-4 h-4 text-sky-700" />
                    Resumo Pré-Consulta em Formato SOAP (com rastreabilidade de origem)
                  </h4>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                    {(
                      [
                        ["S · Subjetivo", patient.soap.subjetivo],
                        ["O · Objetivo", patient.soap.objetivo],
                        ["A · Avaliação (Apoio)", patient.soap.avaliacao],
                        ["P · Plano Sugerido", patient.soap.planoSugerido],
                      ] as const
                    ).map(([title, items]) => (
                      <div key={title} className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-2">
                        <p className="font-bold text-sky-900">{title}</p>
                        {items.map((item, idx) => (
                          <div key={idx} className="bg-white rounded-lg p-2.5 border border-slate-200/80 space-y-1">
                            <p className="text-slate-800 leading-snug">{item.texto}</p>
                            <span className="inline-block text-[10px] font-semibold px-2 py-0.5 rounded bg-sky-100 text-sky-800">
                              Origem: {item.origem}
                            </span>
                          </div>
                        ))}
                      </div>
                    ))}
                  </div>
                </div>

                {/* RF11 & RN04: Sugestão com Aprovar / Editar / Recusar */}
                <div className="rounded-2xl border-2 border-sky-200 bg-sky-50/50 p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="font-bold text-sm text-sky-950">
                      Sugestão de Encaminhamento: {REFERRAL_LABELS[patient.sugestaoEncaminhamento]}
                    </h4>
                    <span className="text-[11px] font-bold uppercase px-2.5 py-0.5 rounded-full bg-white border border-sky-300 text-sky-900">
                      Status: {patient.decisaoProfissional}
                    </span>
                  </div>
                  <p className="text-xs text-slate-700">{patient.justificativaEncaminhamento}</p>

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setIsEditingConduct(false);
                        onDecideSuggestion(patient.id, "approved");
                      }}
                      className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                    >
                      <Check className="w-4 h-4" />
                      Aprovar sugestão
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setDraftConduct(patient.condutaEditada);
                        setIsEditingConduct(true);
                      }}
                      className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                    >
                      <Edit3 className="w-4 h-4" />
                      Editar conduta
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setIsEditingConduct(false);
                        onDecideSuggestion(patient.id, "rejected");
                      }}
                      className="px-4 py-2 rounded-xl bg-white hover:bg-rose-50 text-rose-700 border border-rose-300 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                      Recusar sugestão
                    </button>
                  </div>

                  {isEditingConduct && (
                    <div className="pt-2 space-y-2">
                      <textarea
                        rows={3}
                        value={draftConduct}
                        onChange={(e) => setDraftConduct(e.target.value)}
                        className="w-full p-3 rounded-xl border border-slate-300 bg-white text-xs text-slate-800"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          onDecideSuggestion(patient.id, "edited", draftConduct);
                          setIsEditingConduct(false);
                        }}
                        className="px-4 py-2 rounded-xl bg-sky-700 hover:bg-sky-800 text-white text-xs font-bold cursor-pointer"
                      >
                        Salvar conduta editada
                      </button>
                    </div>
                  )}

                  {/* Conduta registrada + Finalizar e enviar plano (RF12 & RF13) */}
                  <div className="pt-3 border-t border-sky-200 space-y-2">
                    <p className="text-xs font-bold text-slate-700">Conduta registrada pelo profissional:</p>
                    <p className="text-xs bg-white p-3 rounded-xl border border-slate-200 text-slate-800">
                      {patient.condutaEditada}
                    </p>
                    <button
                      type="button"
                      disabled={patient.decisaoProfissional === "pending" || Boolean(evalResult.redFlagAtivo)}
                      onClick={() => onFinalizeAndSendPlan(patient.id, patient.condutaEditada)}
                      className="w-full py-3 rounded-xl bg-sky-800 hover:bg-sky-900 disabled:bg-slate-300 text-white text-sm font-bold flex items-center justify-center gap-2 cursor-pointer disabled:cursor-not-allowed transition"
                    >
                      <Send className="w-4 h-4" />
                      {patient.planoPosConsulta.enviado
                        ? "Plano simplificado enviado ao Canal do Paciente (reenviar)"
                        : "Finalizar atendimento e enviar plano simplificado ao paciente"}
                    </button>
                    {patient.decisaoProfissional === "pending" && !evalResult.redFlagAtivo && (
                      <p className="text-[11px] text-amber-800 text-center">
                        RN04: Aprove, edite ou recuse a sugestão da IA antes de enviar o plano ao paciente.
                      </p>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* ABA 3: AUDITORIA (RF15) */}
            {activeTab === "auditoria" && (
              <div className="p-5 space-y-3">
                <h4 className="font-bold text-sm text-slate-800">
                  Trilha de Auditoria das Decisões e Alertas (RF15)
                </h4>
                <div className="space-y-2 max-h-[460px] overflow-y-auto pr-1">
                  {auditLog.map((ev) => (
                    <div
                      key={ev.id}
                      className="p-3 rounded-xl border border-slate-200 bg-slate-50/70 flex items-start justify-between gap-3 text-xs"
                    >
                      <div className="space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-[11px] text-slate-500">{ev.timestamp}</span>
                          <span className="font-bold text-slate-900">{ev.acao}</span>
                          <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-slate-200 text-slate-700">
                            {ev.ator}
                          </span>
                        </div>
                        <p className="text-slate-600">{ev.detalhe}</p>
                        <p className="text-[11px] text-slate-400">Paciente: {ev.pacienteNome}</p>
                      </div>
                      <span
                        className={`w-2.5 h-2.5 rounded-full mt-1 shrink-0 ${
                          ev.severidade === "critical"
                            ? "bg-rose-600"
                            : ev.severidade === "warning"
                            ? "bg-amber-500"
                            : ev.severidade === "success"
                            ? "bg-emerald-500"
                            : "bg-sky-500"
                        }`}
                      />
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
