"use client";

import { useState } from "react";
import {
  Activity,
  AlertOctagon,
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  ClipboardList,
  Edit3,
  FileCheck2,
  FileText,
  History,
  Pill,
  Send,
  Shield,
  Sliders,
  Sparkles,
  TrendingDown,
  UserCheck,
  Video,
  X,
  ZoomIn,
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
  PRESENCIAL_UPA: "Atendimento Presencial / UPA (Emergência)",
  TELEINTERCONSULTA_NEFRO: "Teleconsulta APS Prioritária + Teleinterconsulta com Nefrologia (PCDT/MS)",
  TELECONSULTA_APS: "Teleconsulta na Atenção Primária (Rastreio Ativo)",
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
  const [zoomExamUrl, setZoomExamUrl] = useState<string | null>(null);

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
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 bg-sky-950 text-white px-5 py-3.5 rounded-2xl shadow-sm">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-sky-800 border border-sky-700 flex items-center justify-center">
            <Activity className="w-5 h-5 text-sky-200" />
          </div>
          <div>
            <h2 className="font-bold text-sm sm:text-base">
              Painel do Profissional · Interface inspirada no PEC (e-SUS APS)
            </h2>
            <p className="text-xs text-sky-200">
              Rastreamento de DRC e organização da fila de telemedicina · O profissional decide em 100% das condutas
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-1.5 text-[11px]">
          <span className="bg-sky-900 border border-sky-700 px-2.5 py-1 rounded-full text-sky-100">
            Camada 1: ML Tabular
          </span>
          <span className="bg-teal-900/80 border border-teal-700 px-2.5 py-1 rounded-full text-teal-100">
            Camada 2: CKD-EPI 2021 + Regras
          </span>
          <span className="bg-indigo-900/80 border border-indigo-700 px-2.5 py-1 rounded-full text-indigo-100">
            Camada 3: LLM Multimodal
          </span>
        </div>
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
                          {p.dadosClinicos.idade}a · {p.dadosClinicos.sexo === "F" ? "Fem" : "Masc"} ·{" "}
                          {p.dadosClinicos.has ? "HAS" : ""}
                          {p.dadosClinicos.has && p.dadosClinicos.dm ? " + " : ""}
                          {p.dadosClinicos.dm ? "DM2" : ""} · {p.cpfMascarado}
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

                    <p className="text-xs text-slate-700 leading-snug bg-white/90 rounded-lg p-2 border border-slate-200/80">
                      {ev.motivoPrincipalFila}
                    </p>

                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {p.reabertoPorCheckIn && (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-rose-100 text-rose-800">
                          REABERTO NO CHECK-IN
                        </span>
                      )}
                      {ev.alertasFarmacologicos.length > 0 && (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-rose-100 text-rose-900">
                          {ev.alertasFarmacologicos.length} ALERTA(S) FARMACOLÓGICO(S)
                        </span>
                      )}
                      {p.examePendente && !p.examePendente.confirmadoPorProfissional && (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-indigo-100 text-indigo-800">
                          EXAME P/ CONFERÊNCIA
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
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            {/* Cabeçalho do paciente + Abas */}
            <div className="p-5 border-b border-slate-200 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-lg font-bold text-slate-900">{patient.nomeFicticio}</h3>
                    <span
                      className={`text-xs font-bold px-2.5 py-0.5 rounded-full border ${
                        PRIORITY_STYLES[evalResult.faixaFinal]
                      }`}
                    >
                      Prioridade: {evalResult.faixaFinal}
                    </span>
                    {evalResult.estagioKdigo && (
                      <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-purple-100 text-purple-900 border border-purple-300">
                        KDIGO {evalResult.estagioKdigo}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-500 mt-1">{patient.perfilSocial}</p>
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

              {/* Faixa rápida de medicações em uso */}
              <div className="flex flex-wrap items-center gap-1.5 pt-1 text-[11px]">
                <span className="font-bold text-slate-600 mr-1">Medicações:</span>
                {patient.medicamentos.map((med, i) => {
                  const isRisky = /ibuprofeno|metformina/i.test(med) && (evalResult.tfgCkdEpi ?? 99) < 30;
                  const isAine = /ibuprofeno/i.test(med);
                  return (
                    <span
                      key={i}
                      className={`px-2 py-0.5 rounded-md border font-medium ${
                        isRisky || isAine
                          ? "bg-rose-50 text-rose-900 border-rose-300 font-bold"
                          : "bg-slate-50 text-slate-700 border-slate-200"
                      }`}
                    >
                      {med}
                    </span>
                  );
                })}
              </div>
            </div>

            {/* Banner de bloqueio de urgência (RF07 / RN03) */}
            {evalResult.redFlagAtivo && (
              <div className="mx-5 mt-5 p-4 rounded-xl bg-rose-50 border-2 border-rose-300 flex items-start gap-3">
                <AlertOctagon className="w-6 h-6 text-rose-600 shrink-0 mt-0.5" />
                <div className="text-sm text-rose-950 space-y-1">
                  <p className="font-bold">
                    Bloqueio de Urgência Ativado (Camada 2 · Regra {evalResult.redFlagAtivo.code})
                  </p>
                  <p className="text-xs">
                    Categoria: <strong>{evalResult.redFlagAtivo.categoria}</strong> — {evalResult.redFlagAtivo.label}.
                    Agendamento de teleconsulta bloqueado; paciente orientado a procurar UPA / SAMU 192. Aviso gerado
                    para a equipe da UBS acompanhar após atendimento de emergência.
                  </p>
                </div>
              </div>
            )}

            {/* ABA 1: TRIAGEM, CONFERÊNCIA DE EXAME, FARMACOVIGILÂNCIA E RECÁLCULO AO VIVO */}
            {activeTab === "triagem" && (
              <div className="p-5 space-y-5">
                {/* RF04: Conferência lado a lado da FOTO REAL do exame */}
                {patient.examePendente && (
                  <div className="rounded-2xl border-2 border-indigo-200 bg-indigo-50/40 p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h4 className="font-bold text-sm text-indigo-950 flex items-center gap-2">
                        <FileCheck2 className="w-4 h-4 text-indigo-700" />
                        Conferência Humana de Laudo Anexado (RF04 · OCR/LLM Multimodal)
                      </h4>
                      {patient.examePendente.confirmadoPorProfissional ? (
                        <span className="text-xs font-bold px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800 flex items-center gap-1">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Confirmado às {patient.examePendente.confirmadoEm}
                        </span>
                      ) : (
                        <span className="text-xs font-bold px-2.5 py-1 rounded-full bg-amber-100 text-amber-900">
                          Aguardando conferência profissional
                        </span>
                      )}
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
                      {/* Foto real extraída do 2.pdf */}
                      <div className="bg-white rounded-xl border border-slate-300 overflow-hidden shadow-xs">
                        {patient.examePendente.imageUrl ? (
                          <button
                            type="button"
                            onClick={() => setZoomExamUrl(patient.examePendente!.imageUrl!)}
                            className="relative block w-full group cursor-pointer"
                            title="Clique para ampliar o laudo"
                          >
                            <img
                              src={patient.examePendente.imageUrl}
                              alt="Foto do laudo laboratorial fictício"
                              className="w-full max-h-64 object-cover object-top"
                            />
                            <span className="absolute bottom-2 right-2 bg-black/70 text-white text-[11px] font-semibold px-2.5 py-1 rounded-lg flex items-center gap-1 group-hover:bg-black">
                              <ZoomIn className="w-3.5 h-3.5" />
                              Ampliar foto
                            </span>
                          </button>
                        ) : (
                          <div className="p-4 text-xs text-slate-500">Prévia da imagem indisponível.</div>
                        )}
                        <div className="px-3 py-2 bg-slate-50 border-t border-slate-200 flex justify-between text-[11px] text-slate-600">
                          <span>{patient.examePendente.laboratorioFicticio}</span>
                          <span>Coleta: {patient.examePendente.dataExame}</span>
                        </div>
                      </div>

                      {/* Valores extraídos + confirmação da Creatinina */}
                      <div className="space-y-3">
                        <p className="text-xs text-slate-700 leading-relaxed">
                          O LLM extraiu os resultados abaixo da foto enviada no WhatsApp. Por segurança (RF04), a{" "}
                          <strong>CKD-EPI 2021</strong> só roda após sua confirmação:
                        </p>

                        <div className="grid grid-cols-2 gap-2 text-xs">
                          <div className="bg-white p-2.5 rounded-xl border border-rose-200">
                            <span className="text-[10px] font-semibold text-slate-500 block">Creatinina (lida)</span>
                            <span className="text-sm font-extrabold text-rose-700">
                              {patient.examePendente.creatininaExtraida.toFixed(2)} mg/dL
                            </span>
                          </div>
                          {patient.examePendente.ureiaMgDl !== undefined && (
                            <div className="bg-white p-2.5 rounded-xl border border-slate-200">
                              <span className="text-[10px] font-semibold text-slate-500 block">Ureia</span>
                              <span className="text-sm font-bold text-slate-900">
                                {patient.examePendente.ureiaMgDl} mg/dL
                              </span>
                            </div>
                          )}
                          {patient.examePendente.potassioMEqL !== undefined && (
                            <div className="bg-white p-2.5 rounded-xl border border-amber-200">
                              <span className="text-[10px] font-semibold text-slate-500 block">Potássio (K+)</span>
                              <span className="text-sm font-bold text-amber-800">
                                {patient.examePendente.potassioMEqL.toFixed(1)} mEq/L
                              </span>
                            </div>
                          )}
                          {patient.examePendente.glicemiaJejumMgDl !== undefined && (
                            <div className="bg-white p-2.5 rounded-xl border border-slate-200">
                              <span className="text-[10px] font-semibold text-slate-500 block">Glicemia jejum</span>
                              <span className="text-sm font-bold text-slate-900">
                                {patient.examePendente.glicemiaJejumMgDl} mg/dL
                              </span>
                            </div>
                          )}
                        </div>

                        <div className="flex items-center gap-2 pt-1">
                          <label className="text-xs font-semibold text-slate-700">Confirmar Creatinina (mg/dL):</label>
                          <input
                            type="number"
                            step="0.05"
                            value={
                              examInputOverride !== ""
                                ? examInputOverride
                                : patient.examePendente.creatininaExtraida.toString()
                            }
                            onChange={(e) => setExamInputOverride(e.target.value)}
                            className="w-24 px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-sm font-bold text-slate-900"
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
                            ? "Atualizar valor confirmado e recalcular CKD-EPI 2021"
                            : "Confirmar valor lido e calcular TFGe (CKD-EPI 2021)"}
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {/* Alertas de Segurança Farmacológica (Destaque clínico do 2.pdf!) */}
                {evalResult.alertasFarmacologicos.length > 0 && (
                  <div className="rounded-2xl border-2 border-rose-200 bg-rose-50/60 p-4 space-y-2.5">
                    <h4 className="font-bold text-sm text-rose-950 flex items-center gap-2">
                      <Pill className="w-4 h-4 text-rose-700" />
                      Alertas de Segurança Farmacológica para Avaliação Médica ({evalResult.alertasFarmacologicos.length})
                    </h4>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                      {evalResult.alertasFarmacologicos.map((al) => (
                        <div
                          key={al.id}
                          className="bg-white rounded-xl p-3 border border-rose-200 shadow-2xs space-y-1 text-xs"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-bold text-rose-900">{al.titulo}</span>
                            <span
                              className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded ${
                                al.severidade === "critico"
                                  ? "bg-rose-600 text-white"
                                  : "bg-amber-100 text-amber-900"
                              }`}
                            >
                              {al.severidade}
                            </span>
                          </div>
                          <p className="text-slate-600 leading-snug">{al.descricao}</p>
                        </div>
                      ))}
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
                      Usa apenas fatores clínico-demográficos basais (<strong>sem creatinina/TFG</strong> — RN05). Top 3
                      fatores explicativos:
                    </p>
                    <ul className="space-y-2">
                      {evalResult.topFatoresMl.map((f, idx) => (
                        <li
                          key={idx}
                          className="text-xs bg-white p-2.5 rounded-xl border border-slate-200 flex items-center justify-between gap-2"
                        >
                          <span className="font-medium text-slate-800">{f.fator}</span>
                          <span
                            className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded shrink-0 ${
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

                  {/* Camada 2: Motor de Regras Determinístico (CKD-EPI 2021 + Longitudinal + Lacuna) */}
                  <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
                    <h4 className="font-bold text-xs uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
                      <Shield className="w-4 h-4 text-teal-700" />
                      Camada 2 · Motor de Regras (Sem IA)
                    </h4>

                    <div className="space-y-2.5 text-xs">
                      <div className="bg-white p-3 rounded-xl border border-slate-200 space-y-2">
                        <p className="text-slate-500 font-semibold">TFGe (CKD-EPI 2021 · Sem Fator de Raça)</p>

                        {/* Comparação longitudinal quando existe creatinina anterior no PEC */}
                        {evalResult.tfgAnterior !== null && patient.dadosClinicos.creatininaAnterior && (
                          <div className="flex flex-wrap items-center gap-2 text-xs bg-slate-50 p-2 rounded-lg border border-slate-200">
                            <div>
                              <span className="text-[10px] text-slate-500 block">
                                {patient.dadosClinicos.creatininaAnterior.dataLabel}
                              </span>
                              <span className="font-bold text-slate-800">
                                {evalResult.tfgAnterior} ({evalResult.estagioAnterior})
                              </span>
                            </div>
                            {evalResult.tfgCkdEpi !== null && (
                              <>
                                <ArrowRight className="w-4 h-4 text-slate-400" />
                                <div>
                                  <span className="text-[10px] text-slate-500 block">Exame confirmado</span>
                                  <span className="font-extrabold text-rose-700">
                                    {evalResult.tfgCkdEpi} ({evalResult.estagioKdigo})
                                  </span>
                                </div>
                              </>
                            )}
                          </div>
                        )}

                        {evalResult.tfgCkdEpi !== null ? (
                          <div className="space-y-1.5">
                            <div className="flex items-baseline gap-2">
                              <span className="text-2xl font-extrabold text-slate-900">{evalResult.tfgCkdEpi}</span>
                              <span className="text-xs text-slate-500">mL/min/1,73m²</span>
                              {evalResult.estagioKdigo && (
                                <span className="text-xs font-bold px-2 py-0.5 rounded bg-purple-100 text-purple-900">
                                  Estágio {evalResult.estagioKdigo}
                                </span>
                              )}
                            </div>

                            {evalResult.progressaoRapida && evalResult.quedaAnualTfg !== null && (
                              <div className="flex items-center gap-1.5 text-[11px] font-bold text-rose-800 bg-rose-50 border border-rose-200 rounded-lg px-2.5 py-1.5">
                                <TrendingDown className="w-4 h-4 text-rose-600 shrink-0" />
                                Progressão rápida (~{evalResult.quedaAnualTfg} mL/min/ano · &gt; 5 mL/min/ano) +
                                cronicidade (&gt; 3 meses)
                              </div>
                            )}

                            {evalResult.alertaTfg && (
                              <p className="text-xs text-orange-950 bg-orange-50 border border-orange-200 rounded-lg p-2 font-medium leading-snug">
                                ⚠️ {evalResult.alertaTfg}
                              </p>
                            )}
                          </div>
                        ) : (
                          <p className="text-slate-600">
                            {patient.examePendente
                              ? "Confirme o valor da foto acima para executar a fórmula CKD-EPI 2021."
                              : "Sem creatinina recente confirmada (última há > 12 meses)."}
                          </p>
                        )}
                      </div>

                      {evalResult.lacunaRastreio && (
                        <div className="bg-amber-50 border border-amber-300 rounded-xl p-3 text-amber-950">
                          <p className="font-bold flex items-center gap-1.5">
                            <AlertTriangle className="w-4 h-4 text-amber-700" />
                            Alerta de Lacuna de Rastreio (&gt; 12 meses)
                          </p>
                          <p className="mt-1 leading-snug">
                            Paciente com HAS/DM2 sem creatinina sérica e sem RAC há{" "}
                            <strong>{patient.dadosClinicos.mesesSemCreatinina} meses</strong>. Não aprovar renovação
                            cega; indicar busca ativa em Teleconsulta APS.
                          </p>
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* Formulário interativo para recálculo ao vivo (RF08 / Critério de aceite 2) */}
                <div className="rounded-2xl border border-slate-200 p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="font-bold text-sm text-slate-800">
                      Dados Clínicos (edite para testar recálculo ao vivo)
                    </h4>
                    <span className="text-[11px] text-sky-700 font-semibold">
                      Recalcula faixa ML + CKD-EPI 2021 em tempo real
                    </span>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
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
                      <span className="text-slate-600 font-semibold">PA Sistólica</span>
                      <input
                        type="number"
                        value={patient.dadosClinicos.pas}
                        onChange={(e) => handleFieldChange("pas", Number(e.target.value) || 0)}
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 font-semibold"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-slate-600 font-semibold">PA Diastólica</span>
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
                    <label className="space-y-1">
                      <span className="text-slate-600 font-semibold">HbA1c (%)</span>
                      <input
                        type="number"
                        step="0.1"
                        value={patient.dadosClinicos.hba1c ?? ""}
                        placeholder="—"
                        onChange={(e) =>
                          handleFieldChange("hba1c", e.target.value === "" ? undefined : Number(e.target.value))
                        }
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
                        {evalResult.redFlagAtivo
                          ? "Teleconsulta Bloqueada (Urgência)"
                          : "Sala de Teleconsulta Integrada ao PEC (Simulada)"}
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
                    {evalResult.redFlagAtivo ? "Encaminhamento UPA / SAMU 192" : "● Prontuário + WhatsApp sincronizados"}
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

                {/* Exames sugeridos (quando aplicável) */}
                {patient.examesSugeridos && patient.examesSugeridos.length > 0 && (
                  <div className="rounded-xl border border-teal-200 bg-teal-50/60 p-3.5 text-xs space-y-1.5">
                    <p className="font-bold text-teal-950">Sugestão de Solicitação de Exames (Diretriz MS/KDIGO):</p>
                    <ul className="list-disc pl-4 space-y-0.5 text-teal-900">
                      {patient.examesSugeridos.map((ex, i) => (
                        <li key={i}>{ex}</li>
                      ))}
                    </ul>
                  </div>
                )}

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
                  <p className="text-xs text-slate-700 leading-relaxed">{patient.justificativaEncaminhamento}</p>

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
                    <p className="text-xs bg-white p-3 rounded-xl border border-slate-200 text-slate-800 leading-relaxed">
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
                        ? "Plano simplificado enviado ao paciente (reenviar)"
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
                <div className="space-y-2 max-h-[480px] overflow-y-auto pr-1">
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
                          {ev.ruleCode && (
                            <span className="font-mono text-[10px] font-bold px-2 py-0.5 rounded bg-rose-100 text-rose-800">
                              {ev.ruleCode}
                            </span>
                          )}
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

      {/* Modal de zoom da foto do exame */}
      {zoomExamUrl && (
        <div
          className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
          onClick={() => setZoomExamUrl(null)}
        >
          <div className="relative max-w-xl w-full bg-white rounded-2xl overflow-hidden shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              onClick={() => setZoomExamUrl(null)}
              className="absolute top-3 right-3 p-1.5 rounded-full bg-black/60 text-white hover:bg-black cursor-pointer"
              aria-label="Fechar visualização"
            >
              <X className="w-5 h-5" />
            </button>
            <img src={zoomExamUrl} alt="Laudo laboratorial ampliado" className="w-full max-h-[85vh] object-contain" />
          </div>
        </div>
      )}
    </div>
  );
}
