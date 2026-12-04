"use client";

import { useEffect, useRef, useState } from "react";
import {
  AlertOctagon,
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  ClipboardList,
  Edit3,
  FileCheck2,
  FlaskConical,
  History,
  Pill,
  Send,
  Shield,
  ShieldCheck,
  Sliders,
  Sparkles,
  Stethoscope,
  TrendingDown,
  UserCheck,
  Video,
  X,
  ZoomIn,
} from "lucide-react";
import { AuditEvent, ClinicalData, DecisionAction, PatientCase, PlanContent, PriorityBand, ReferralType } from "@/lib/types";

interface ProfessionalPanelProps {
  patients: PatientCase[]; // já chegam ordenados pela prioridade (RF09)
  selectedPatientId: string;
  auditLog: AuditEvent[];
  auditIntact: boolean | null;
  busy: boolean;
  onSelectPatient: (patientId: string) => void;
  onUpdateClinicalData: (patientId: string, changes: Partial<Record<keyof ClinicalData, unknown>>) => Promise<boolean>;
  onConfirmExam: (patientId: string, confirmedValue: number, examDate?: string) => Promise<boolean>;
  onDecideSuggestion: (
    patientId: string,
    action: Exclude<DecisionAction, "pending">,
    editedPlan?: string
  ) => Promise<boolean>;
  onPreviewPlan: (patientId: string) => Promise<PlanContent | null>;
  onFinalizeAndSendPlan: (patientId: string, plan: PlanContent) => Promise<boolean>;
}

/** Cores de classificação de risco: sempre com texto, nunca só a cor. */
const PRIORITY: Record<PriorityBand, { label: string; pill: string; bar: string }> = {
  URGENCIA: { label: "Urgência", pill: "bg-red-600 text-white", bar: "bg-red-600" },
  ALTA: { label: "Alta", pill: "bg-orange-100 text-orange-800 ring-1 ring-orange-200", bar: "bg-orange-500" },
  MEDIA: { label: "Média", pill: "bg-amber-100 text-amber-800 ring-1 ring-amber-200", bar: "bg-amber-400" },
  BAIXA: { label: "Baixa", pill: "bg-emerald-100 text-emerald-800 ring-1 ring-emerald-200", bar: "bg-emerald-500" },
};

const DECISION: Record<DecisionAction, { label: string; style: string }> = {
  pending: { label: "Pendente", style: "bg-slate-100 text-slate-700" },
  approved: { label: "Aprovada", style: "bg-emerald-100 text-emerald-800" },
  edited: { label: "Editada", style: "bg-brand-100 text-brand-800" },
  rejected: { label: "Recusada", style: "bg-red-100 text-red-800" },
};

const REFERRAL_LABELS: Record<ReferralType, string> = {
  PRESENCIAL_UPA: "Atendimento Presencial / UPA (Emergência)",
  TELEINTERCONSULTA_NEFRO: "Teleconsulta APS Prioritária + Teleinterconsulta com Nefrologia (PCDT/MS)",
  TELECONSULTA_APS: "Teleconsulta na Atenção Primária (Rastreio Ativo)",
  ROTINA_UBS: "Acompanhamento de Rotina na UBS",
};

/** Números no padrão brasileiro (vírgula decimal), como no prontuário. */
const num = (value: number, digits = 1) =>
  value.toLocaleString("pt-BR", { minimumFractionDigits: digits, maximumFractionDigits: digits });

const SOAP_LETTERS = ["S", "O", "A", "P"] as const;
const SOAP_TITLES = ["Subjetivo", "Objetivo", "Avaliação (apoio)", "Plano sugerido"];

function Avatar({ initials, size = "md" }: { initials: string; size?: "md" | "lg" }) {
  return (
    <span
      aria-hidden
      className={`shrink-0 rounded-full bg-brand-100 text-brand-800 font-semibold flex items-center justify-center ${
        size === "lg" ? "w-12 h-12 text-base" : "w-9 h-9 text-xs"
      }`}
    >
      {initials}
    </span>
  );
}

/** Campo numérico que só envia valor completo e dentro do intervalo, após uma pausa na digitação. */
function NumberField({
  label,
  unit,
  value,
  min,
  max,
  step,
  optional,
  onCommit,
}: {
  label: string;
  unit?: string;
  value: number | null | undefined;
  min: number;
  max: number;
  step?: string;
  optional?: boolean;
  onCommit: (value: number | null) => void;
}) {
  const [draft, setDraft] = useState(value?.toString() ?? "");
  const [editing, setEditing] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => {
    if (!editing) setDraft(value?.toString() ?? "");
  }, [value, editing]);
  useEffect(() => () => clearTimeout(timer.current), []);

  function commit(text: string) {
    clearTimeout(timer.current);
    const parsed = text === "" ? null : Number(text);
    if (parsed === null ? !optional : !(parsed >= min && parsed <= max)) return;
    if (parsed !== (value ?? null)) onCommit(parsed);
  }

  return (
    <label className="block space-y-1">
      <span className="label">{label}</span>
      <div className="relative">
        <input
          type="number"
          step={step}
          min={min}
          max={max}
          value={draft}
          placeholder="—"
          aria-label={label}
          onFocus={() => setEditing(true)}
          onChange={(e) => {
            const text = e.target.value;
            setDraft(text);
            clearTimeout(timer.current);
            timer.current = setTimeout(() => commit(text), 800);
          }}
          onBlur={() => {
            commit(draft);
            setEditing(false);
          }}
          onKeyDown={(e) => e.key === "Enter" && commit(draft)}
          className={`input font-semibold ${unit ? "pr-14" : ""}`}
        />
        {unit && (
          <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[11px] text-muted">
            {unit}
          </span>
        )}
      </div>
    </label>
  );
}

function Metric({ label, value, tone = "default" }: { label: string; value: string; tone?: "default" | "alert" }) {
  return (
    <div className={`rounded-lg border px-3 py-2 ${tone === "alert" ? "border-red-200 bg-red-50" : "border-line bg-white"}`}>
      <span className="block text-[11px] text-muted">{label}</span>
      <span className={`text-sm font-bold ${tone === "alert" ? "text-red-700" : "text-ink"}`}>{value}</span>
    </div>
  );
}

export function ProfessionalPanel({
  patients,
  selectedPatientId,
  auditLog,
  auditIntact,
  busy,
  onSelectPatient,
  onUpdateClinicalData,
  onConfirmExam,
  onDecideSuggestion,
  onPreviewPlan,
  onFinalizeAndSendPlan,
}: ProfessionalPanelProps) {
  const [activeTab, setActiveTab] = useState<"triagem" | "teleconsulta" | "auditoria">("triagem");
  const [examInputOverride, setExamInputOverride] = useState<string>("");
  const [isEditingConduct, setIsEditingConduct] = useState(false);
  const [draftConduct, setDraftConduct] = useState("");
  const [zoomExamUrl, setZoomExamUrl] = useState<string | null>(null);

  const [examDate, setExamDate] = useState("");
  const [planDraft, setPlanDraft] = useState<PlanContent | null>(null);

  const evaluatedList = patients.map((p) => ({ patient: p, evalResult: p.avaliacao }));
  const patient = patients.find((p) => p.id === selectedPatientId) ?? patients[0];
  const evalResult = patient.avaliacao;
  const exam = patient.examePendente;
  const canFinalize =
    (patient.decisaoProfissional === "approved" || patient.decisaoProfissional === "edited") &&
    !evalResult.redFlagAtivo;

  // rascunhos pertencem a um paciente, um exame e uma decisão: mudou qualquer um, descarta
  useEffect(() => {
    setExamInputOverride("");
    setExamDate("");
  }, [patient.id, exam?.id]);
  useEffect(() => setIsEditingConduct(false), [patient.id]);
  useEffect(() => setPlanDraft(null), [patient.id, patient.decisaoProfissional, patient.condutaEditada]);

  const examValue = examInputOverride !== "" ? examInputOverride : exam?.creatininaExtraida?.toString() ?? "";
  const examDateMissing = exam?.dataExame === "não identificada";
  const canConfirmExam =
    Number(examValue) >= 0.1 && Number(examValue) <= 25 && (!examDateMissing || examDate !== "");

  function handleFieldChange<K extends keyof ClinicalData>(key: K, value: ClinicalData[K] | null) {
    onUpdateClinicalData(patient.id, { [key]: value });
  }

  const conditions = (p: PatientCase) =>
    [p.dadosClinicos.has && "HAS", p.dadosClinicos.dm && "DM2"].filter(Boolean).join(" + ") || "—";

  const tabs = [
    { id: "triagem", label: "Triagem & IA", icon: Sliders },
    { id: "teleconsulta", label: "SOAP & Teleconsulta", icon: Video },
    { id: "auditoria", label: `Auditoria (${auditLog.length})`, icon: History },
  ] as const;

  return (
    <div className="max-w-7xl mx-auto px-4 py-6 space-y-5">
      {/* Título da página (RNF08: inspirado no PEC, sem se passar pelo sistema oficial) */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="eyebrow">Painel do profissional · interface inspirada no PEC (e-SUS APS)</p>
          <h2 className="text-2xl font-semibold text-ink mt-0.5">Atendimentos à distância</h2>
          <p className="text-sm text-muted">
            Rastreamento de DRC e fila de telemedicina. O profissional decide em todas as condutas.
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <span className="chip bg-white ring-1 ring-line text-muted">
            <Sparkles className="w-3 h-3 text-brand-600" /> Camada 1 · ML tabular
          </span>
          <span className="chip bg-white ring-1 ring-line text-muted">
            <Shield className="w-3 h-3 text-teal-600" /> Camada 2 · CKD-EPI 2021 + regras
          </span>
          <span className="chip bg-white ring-1 ring-line text-muted">
            <Stethoscope className="w-3 h-3 text-indigo-600" /> Camada 3 · LLM multimodal
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Fila priorizada (RF09) */}
        <aside className="lg:col-span-4 card overflow-hidden lg:sticky lg:top-24">
          <div className="card-header">
            <h3 className="card-title">
              <ClipboardList className="w-4 h-4 text-brand-600" />
              Fila Priorizada ({evaluatedList.length})
            </h3>
            <span className="text-[11px] text-muted">Ordenação explicável</span>
          </div>

          <ul className="divide-y divide-line">
            {evaluatedList.map(({ patient: p, evalResult: ev }) => {
              const isSelected = p.id === patient.id;
              const priority = PRIORITY[ev.faixaFinal];
              return (
                <li key={p.id}>
                  <button
                    type="button"
                    onClick={() => onSelectPatient(p.id)}
                    aria-current={isSelected}
                    className={`relative w-full text-left pl-5 pr-4 py-3.5 transition cursor-pointer ${
                      isSelected ? "bg-brand-50" : "hover:bg-canvas/60"
                    }`}
                  >
                    <span aria-hidden className={`absolute left-0 top-0 bottom-0 w-1.5 ${priority.bar}`} />
                    <div className="flex items-start gap-3">
                      <Avatar initials={p.iniciais} />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-2">
                          <p className={`text-sm font-semibold leading-tight ${isSelected ? "text-brand-800" : "text-ink"}`}>
                            {p.nomeFicticio}
                          </p>
                          <span className={`chip shrink-0 ${priority.pill}`}>{priority.label}</span>
                        </div>
                        <p className="text-xs text-muted mt-0.5">
                          {p.dadosClinicos.idade} anos · {p.dadosClinicos.sexo === "F" ? "Fem" : "Masc"} · {conditions(p)}
                        </p>
                        <p className="text-xs text-ink/80 leading-snug mt-1.5 line-clamp-2">{ev.motivoPrincipalFila}</p>
                        <div className="mt-2 flex flex-wrap gap-1">
                          {p.reabertoPorCheckIn && (
                            <span className="chip bg-red-100 text-red-800">REABERTO NO CHECK-IN</span>
                          )}
                          {ev.alertasFarmacologicos.length > 0 && (
                            <span className="chip bg-red-50 text-red-800">
                              <Pill className="w-3 h-3" /> {ev.alertasFarmacologicos.length} alerta(s) de medicamento
                            </span>
                          )}
                          {p.examePendente && !p.examePendente.confirmadoPorProfissional && (
                            <span className="chip bg-indigo-50 text-indigo-800">
                              <FlaskConical className="w-3 h-3" /> Exame p/ conferência
                            </span>
                          )}
                          {p.planoPosConsulta.enviado && (
                            <span className="chip bg-emerald-50 text-emerald-800">
                              <Send className="w-3 h-3" /> Plano enviado
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        </aside>

        {/* Prontuário */}
        <section className="lg:col-span-8 card overflow-hidden">
          {/* Cabeçalho do cidadão */}
          <div className="px-5 pt-5 space-y-4">
            <div className="flex flex-wrap items-start gap-4">
              <Avatar initials={patient.iniciais} size="lg" />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-lg font-semibold text-ink">{patient.nomeFicticio}</h3>
                  <span className={`chip ${PRIORITY[evalResult.faixaFinal].pill}`}>
                    Prioridade: {PRIORITY[evalResult.faixaFinal].label}
                  </span>
                  {evalResult.estagioKdigo && (
                    <span className="chip bg-purple-100 text-purple-800 ring-1 ring-purple-200">
                      KDIGO {evalResult.estagioKdigo}
                    </span>
                  )}
                </div>
                <p className="text-xs text-muted mt-1">
                  {patient.dadosClinicos.idade} anos · {patient.dadosClinicos.sexo === "F" ? "Feminino" : "Masculino"} ·
                  CPF {patient.cpfMascarado} · {patient.unidade}
                </p>
                <p className="text-xs text-muted">{patient.perfilSocial}</p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <span className="eyebrow mr-1">Medicamentos em uso</span>
              {patient.medicamentos.map((med, i) => {
                const isRisky = evalResult.alertasFarmacologicos.some((a) =>
                  med.toLowerCase().includes(a.medicamento.toLowerCase())
                );
                return (
                  <span
                    key={i}
                    className={`chip ${isRisky ? "bg-red-50 text-red-800 ring-1 ring-red-200" : "bg-canvas text-ink"}`}
                  >
                    {isRisky && <AlertTriangle className="w-3 h-3" />}
                    {med}
                  </span>
                );
              })}
            </div>

            {/* Abas */}
            <nav className="flex gap-1 border-b border-line -mx-5 px-5" aria-label="Seções do prontuário">
              {tabs.map(({ id, label, icon: Icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setActiveTab(id)}
                  aria-pressed={activeTab === id}
                  className={`tab ${activeTab === id ? "tab-active" : ""}`}
                >
                  <Icon className="w-4 h-4" />
                  {label}
                </button>
              ))}
            </nav>
          </div>

          {/* Bloqueio de urgência (RF07 / RN03) */}
          {evalResult.redFlagAtivo && (
            <div className="mx-5 mt-5 rounded-lg bg-red-600 text-white p-4 flex items-start gap-3">
              <AlertOctagon className="w-6 h-6 shrink-0" />
              <div className="text-sm space-y-1">
                <p className="font-semibold">
                  Bloqueio de Urgência Ativado (Camada 2 · Regra {evalResult.redFlagAtivo.code})
                </p>
                <p className="text-red-50 text-xs leading-relaxed">
                  {evalResult.redFlagAtivo.categoria}: {evalResult.redFlagAtivo.label}. Teleconsulta bloqueada;
                  paciente orientado a procurar UPA / SAMU 192. A equipe da UBS deve acompanhar após o atendimento.
                </p>
              </div>
            </div>
          )}

          {/* ABA 1: TRIAGEM */}
          {activeTab === "triagem" && (
            <div className="p-5 space-y-5">
              {evalResult.pendencias.length > 0 && (
                <div className="callout border-amber-400 bg-amber-50 text-amber-950">
                  <p className="font-semibold mb-1 flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4 text-amber-600" /> Pendências para o profissional
                  </p>
                  <ul className="list-disc pl-5 space-y-0.5 text-xs">
                    {evalResult.pendencias.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                </div>
              )}

              {/* RF04: Conferência do laudo */}
              {exam && (
                <div className="rounded-xl border border-line overflow-hidden">
                  <div className="card-header bg-canvas/50">
                    <h4 className="card-title">
                      <FileCheck2 className="w-4 h-4 text-indigo-600" />
                      Conferência do laudo anexado (RF04)
                    </h4>
                    {exam.confirmadoPorProfissional ? (
                      <span className="chip bg-emerald-100 text-emerald-800">
                        <CheckCircle2 className="w-3.5 h-3.5" /> Confirmado às {exam.confirmadoEm}
                      </span>
                    ) : (
                      <span className="chip bg-amber-100 text-amber-900">Aguardando conferência profissional</span>
                    )}
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-5 p-4">
                    <figure className="rounded-lg border border-line overflow-hidden bg-white">
                      {exam.imageUrl ? (
                        <button
                          type="button"
                          onClick={() => setZoomExamUrl(exam.imageUrl!)}
                          className="relative block w-full group cursor-pointer"
                          title="Clique para ampliar o laudo"
                        >
                          <img
                            src={exam.imageUrl}
                            alt="Foto do laudo laboratorial fictício"
                            className="w-full max-h-64 object-cover object-top"
                          />
                          <span className="absolute bottom-2 right-2 bg-ink/80 text-white text-[11px] font-semibold px-2.5 py-1 rounded-md flex items-center gap-1 group-hover:bg-ink">
                            <ZoomIn className="w-3.5 h-3.5" />
                            Ampliar foto
                          </span>
                        </button>
                      ) : (
                        <div className="p-4 text-xs text-muted">Prévia da imagem indisponível.</div>
                      )}
                      <figcaption className="px-3 py-2 border-t border-line flex justify-between text-[11px] text-muted">
                        <span>{exam.laboratorioFicticio || "Laboratório não identificado"}</span>
                        <span>Coleta: {exam.dataExame}</span>
                      </figcaption>
                    </figure>

                    <div className="space-y-3">
                      <p className="text-xs text-muted leading-relaxed">
                        Confira os valores com a foto. Por segurança, a <strong className="text-ink">CKD-EPI 2021</strong>{" "}
                        só usa este exame após sua confirmação.
                        <span className="block mt-0.5">Origem da leitura: {exam.fonteExtracao}</span>
                      </p>

                      <div className="grid grid-cols-2 gap-2">
                        <Metric
                          label="Creatinina (lida)"
                          tone="alert"
                          value={exam.creatininaExtraida != null ? `${num(exam.creatininaExtraida, 2)} mg/dL` : "não lida"}
                        />
                        {exam.ureiaMgDl != null && <Metric label="Ureia" value={`${exam.ureiaMgDl} mg/dL`} />}
                        {exam.potassioMEqL != null && (
                          <Metric label="Potássio (K+)" value={`${num(exam.potassioMEqL)} mEq/L`} />
                        )}
                        {exam.glicemiaJejumMgDl != null && (
                          <Metric label="Glicemia de jejum" value={`${exam.glicemiaJejumMgDl} mg/dL`} />
                        )}
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <label className="block space-y-1">
                          <span className="label">Creatinina conferida (mg/dL)</span>
                          <input
                            type="number"
                            step="0.05"
                            aria-label="Creatinina conferida"
                            value={examValue}
                            onChange={(e) => setExamInputOverride(e.target.value)}
                            className="input font-semibold"
                          />
                        </label>
                        {examDateMissing && (
                          <label className="block space-y-1">
                            <span className="label">Data da coleta</span>
                            <input
                              type="date"
                              value={examDate}
                              onChange={(e) => setExamDate(e.target.value)}
                              className="input"
                            />
                          </label>
                        )}
                      </div>

                      <button
                        type="button"
                        disabled={!canConfirmExam || busy}
                        onClick={() => onConfirmExam(patient.id, Number(examValue), examDate || undefined)}
                        className="btn btn-primary w-full"
                      >
                        <UserCheck className="w-4 h-4" />
                        {exam.confirmadoPorProfissional
                          ? "Atualizar valor confirmado e recalcular CKD-EPI 2021"
                          : "Confirmar valor lido e calcular TFGe (CKD-EPI 2021)"}
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* Segurança farmacológica */}
              {evalResult.alertasFarmacologicos.length > 0 && (
                <div className="space-y-2">
                  <h4 className="card-title">
                    <Pill className="w-4 h-4 text-red-600" />
                    Alertas de segurança farmacológica ({evalResult.alertasFarmacologicos.length})
                  </h4>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                    {evalResult.alertasFarmacologicos.map((al) => (
                      <div key={al.id} className="callout border-red-500 bg-red-50/70 space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-red-900">{al.titulo}</span>
                          <span
                            className={`chip uppercase ${
                              al.severidade === "critico" ? "bg-red-600 text-white" : "bg-amber-100 text-amber-900"
                            }`}
                          >
                            {al.severidade === "critico" ? "crítico" : al.severidade}
                          </span>
                        </div>
                        <p className="text-xs text-ink/80 leading-snug">{al.descricao}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Camadas 1 e 2 */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="rounded-xl border border-line">
                  <div className="card-header">
                    <h4 className="card-title">
                      <Sparkles className="w-4 h-4 text-brand-600" />
                      Camada 1 · Modelo Preditivo (ML)
                    </h4>
                    <span className={`chip ${PRIORITY[evalResult.faixaMl].pill}`}>
                      Faixa {PRIORITY[evalResult.faixaMl].label}
                    </span>
                  </div>
                  <div className="p-4 space-y-3">
                    <p className="text-xs text-muted">
                      Fatores clínicos basais, <strong className="text-ink">sem creatinina nem TFG</strong> (RN05). Três
                      fatores de maior peso:
                    </p>
                    <ul className="space-y-2">
                      {evalResult.topFatoresMl.map((f, idx) => {
                        const width = f.impacto === "alto" ? "w-full" : f.impacto === "medio" ? "w-2/3" : "w-1/3";
                        return (
                          <li key={idx} className="space-y-1">
                            <div className="flex items-center justify-between gap-2 text-xs">
                              <span className="font-medium text-ink">{f.fator}</span>
                              <span className="text-muted">peso {f.impacto === "medio" ? "médio" : f.impacto}</span>
                            </div>
                            <div className="h-1.5 rounded-full bg-canvas overflow-hidden">
                              <div className={`h-full rounded-full bg-brand-500 ${width}`} />
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                    {evalResult.fatoresRegistrados.length > 0 && (
                      <p className="text-xs text-muted">
                        <strong className="text-ink">Também no prontuário:</strong>{" "}
                        {evalResult.fatoresRegistrados.join(" · ")}
                      </p>
                    )}
                    <p className="text-[11px] text-muted/80">{evalResult.avisos[1]}</p>
                  </div>
                </div>

                <div className="rounded-xl border border-line">
                  <div className="card-header">
                    <h4 className="card-title">
                      <Shield className="w-4 h-4 text-teal-600" />
                      Camada 2 · Motor de Regras (Sem IA)
                    </h4>
                  </div>
                  <div className="p-4 space-y-3 text-xs">
                    <p className="eyebrow">TFGe · CKD-EPI 2021, sem fator de raça</p>

                    {evalResult.tfgAnterior !== null && patient.dadosClinicos.creatininaAnterior && (
                      <div className="flex flex-wrap items-center gap-3 rounded-lg bg-canvas/70 px-3 py-2">
                        <div>
                          <span className="text-[11px] text-muted block">
                            {patient.dadosClinicos.creatininaAnterior.dataLabel}
                          </span>
                          <span className="font-semibold text-ink">
                            {num(evalResult.tfgAnterior)} ({evalResult.estagioAnterior})
                          </span>
                        </div>
                        {evalResult.tfgCkdEpi !== null && (
                          <>
                            <ArrowRight className="w-4 h-4 text-muted" />
                            <div>
                              <span className="text-[11px] text-muted block">Exame confirmado</span>
                              <span className="font-bold text-red-700">
                                {num(evalResult.tfgCkdEpi)} ({evalResult.estagioKdigo})
                              </span>
                            </div>
                          </>
                        )}
                      </div>
                    )}

                    {evalResult.tfgCkdEpi !== null ? (
                      <div className="space-y-2">
                        <div className="flex items-baseline gap-2">
                          <span className="text-3xl font-semibold text-ink tabular-nums">{num(evalResult.tfgCkdEpi)}</span>
                          <span className="text-muted">mL/min/1,73m²</span>
                          {evalResult.estagioKdigo && (
                            <span className="chip bg-purple-100 text-purple-800">Estágio {evalResult.estagioKdigo}</span>
                          )}
                        </div>
                        {evalResult.progressaoRapida && evalResult.quedaAnualTfg !== null && (
                          <p className="flex items-center gap-1.5 font-semibold text-red-800">
                            <TrendingDown className="w-4 h-4 text-red-600 shrink-0" />
                            Progressão rápida (~{num(evalResult.quedaAnualTfg)} mL/min/ano · &gt; 5 mL/min/ano)
                            {evalResult.cronicidadeConfirmada && " + cronicidade (> 3 meses)"}
                          </p>
                        )}
                      </div>
                    ) : (
                      <p className="text-muted">
                        {exam
                          ? "Confirme o valor da foto acima para calcular a TFGe deste exame."
                          : "Sem exame novo conferido."}
                      </p>
                    )}

                    {evalResult.alertaTfg && (
                      <p className="callout border-orange-400 bg-orange-50 text-orange-950 text-xs leading-snug">
                        {evalResult.tfgCkdEpi === null && <strong>Pelo exame anterior do prontuário: </strong>}
                        {evalResult.alertaTfg}
                      </p>
                    )}

                    {evalResult.lacunaRastreio && (
                      <div className="callout border-amber-400 bg-amber-50 text-amber-950 text-xs">
                        <p className="font-semibold flex items-center gap-1.5">
                          <AlertTriangle className="w-4 h-4 text-amber-600" />
                          Lacuna de rastreio (&gt; 12 meses)
                        </p>
                        <p className="mt-1 leading-snug">
                          HAS/DM sem creatinina conferida{" "}
                          <strong>
                            {patient.dadosClinicos.mesesSemCreatinina != null
                              ? `há ${patient.dadosClinicos.mesesSemCreatinina} meses`
                              : "no prontuário"}
                          </strong>
                          . Não renovar receita sem avaliação; indicar teleconsulta de rastreio.
                        </p>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Recálculo ao vivo (RF08) */}
              <div className="rounded-xl border border-line">
                <div className="card-header">
                  <h4 className="card-title">Dados clínicos</h4>
                  <span className="text-[11px] text-brand-700 font-semibold">
                    Edite para recalcular a faixa do modelo e as regras na hora
                  </span>
                </div>
                <div key={patient.id} className="grid grid-cols-2 sm:grid-cols-5 gap-3 p-4">
                  <NumberField
                    label="Idade"
                    unit="anos"
                    value={patient.dadosClinicos.idade}
                    min={18}
                    max={120}
                    onCommit={(v) => handleFieldChange("idade", v!)}
                  />
                  <NumberField
                    label="PA Sistólica"
                    unit="mmHg"
                    value={patient.dadosClinicos.pas}
                    min={50}
                    max={300}
                    onCommit={(v) => handleFieldChange("pas", v!)}
                  />
                  <NumberField
                    label="PA Diastólica"
                    unit="mmHg"
                    value={patient.dadosClinicos.pad}
                    min={30}
                    max={200}
                    onCommit={(v) => handleFieldChange("pad", v!)}
                  />
                  <NumberField
                    label="IMC"
                    unit="kg/m²"
                    step="0.1"
                    value={patient.dadosClinicos.imc}
                    min={10}
                    max={90}
                    onCommit={(v) => handleFieldChange("imc", v!)}
                  />
                  <NumberField
                    label="HbA1c"
                    unit="%"
                    step="0.1"
                    value={patient.dadosClinicos.hba1c}
                    min={3}
                    max={20}
                    optional
                    onCommit={(v) => handleFieldChange("hba1c", v)}
                  />
                </div>
              </div>
            </div>
          )}

          {/* ABA 2: SOAP + TELECONSULTA + DECISÃO */}
          {activeTab === "teleconsulta" && (
            <div className="p-5 space-y-5">
              {/* Sala simulada de teleconsulta (RF12) */}
              <div
                className={`rounded-xl p-4 flex flex-wrap items-center justify-between gap-3 text-white ${
                  evalResult.redFlagAtivo ? "bg-red-700" : "bg-brand-900"
                }`}
              >
                <div className="flex items-center gap-3">
                  <span className="w-10 h-10 rounded-full bg-white/10 flex items-center justify-center">
                    <Video className="w-5 h-5" />
                  </span>
                  <div>
                    <p className="text-[11px] uppercase tracking-wider text-white/70 font-semibold">
                      {evalResult.redFlagAtivo ? "Teleconsulta bloqueada (urgência)" : "Sala de teleconsulta (simulada)"}
                    </p>
                    <p className="font-semibold text-sm">{patient.nomeFicticio}</p>
                  </div>
                </div>
                <span className="chip bg-white/15 text-white">
                  {evalResult.redFlagAtivo ? "Encaminhamento UPA / SAMU 192" : "● Prontuário e canal do paciente ligados"}
                </span>
              </div>

              {/* RF10: SOAP com origem */}
              <div className="space-y-3">
                <div>
                  <h4 className="card-title">Resumo pré-consulta (SOAP)</h4>
                  <p className="text-xs text-muted">Cada informação indica de onde veio.</p>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {[patient.soap.subjetivo, patient.soap.objetivo, patient.soap.avaliacao, patient.soap.planoSugerido].map(
                    (items, index) => (
                      <div key={SOAP_LETTERS[index]} className="rounded-xl border border-line p-3.5 space-y-2.5">
                        <p className="flex items-center gap-2 text-sm font-semibold text-ink">
                          <span className="w-6 h-6 rounded-md bg-brand-600 text-white text-xs font-bold flex items-center justify-center">
                            {SOAP_LETTERS[index]}
                          </span>
                          {SOAP_TITLES[index]}
                        </p>
                        {items.map((item, idx) => (
                          <div key={idx} className="border-l-2 border-brand-200 pl-3 space-y-1">
                            <p className="text-xs text-ink leading-snug">{item.texto}</p>
                            <span className="text-[10px] font-semibold text-brand-700">Origem: {item.origem}</span>
                          </div>
                        ))}
                      </div>
                    )
                  )}
                </div>
              </div>

              {patient.examesSugeridos && patient.examesSugeridos.length > 0 && (
                <div className="callout border-teal-500 bg-teal-50/70 text-teal-950 text-xs space-y-1.5">
                  <p className="font-semibold text-sm">Exames sugeridos (diretriz MS/KDIGO)</p>
                  <ul className="list-disc pl-4 space-y-0.5">
                    {patient.examesSugeridos.map((ex, i) => (
                      <li key={i}>{ex}</li>
                    ))}
                  </ul>
                </div>
              )}

              {/* RF11 & RN04: decisão do profissional */}
              <div className="rounded-xl border-2 border-brand-200">
                <div className="card-header bg-brand-50/60 border-brand-100">
                  <div>
                    <p className="eyebrow">Sugestão de encaminhamento</p>
                    <h4 className="text-sm font-semibold text-ink">{REFERRAL_LABELS[patient.sugestaoEncaminhamento]}</h4>
                  </div>
                  <span className={`chip ${DECISION[patient.decisaoProfissional].style}`}>
                    Status: {DECISION[patient.decisaoProfissional].label}
                  </span>
                </div>

                <div className="p-4 space-y-4">
                  <p className="text-xs text-muted leading-relaxed">{patient.justificativaEncaminhamento}</p>

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        setIsEditingConduct(false);
                        onDecideSuggestion(patient.id, "approved");
                      }}
                      className="btn btn-success"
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
                      className="btn btn-secondary"
                    >
                      <Edit3 className="w-4 h-4" />
                      Editar conduta
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        setIsEditingConduct(false);
                        onDecideSuggestion(patient.id, "rejected");
                      }}
                      className="btn btn-danger"
                    >
                      <X className="w-4 h-4" />
                      Recusar sugestão
                    </button>
                  </div>

                  {isEditingConduct && (
                    <div className="space-y-2">
                      <textarea
                        rows={4}
                        value={draftConduct}
                        onChange={(e) => setDraftConduct(e.target.value)}
                        className="input text-sm leading-relaxed"
                      />
                      <div className="flex gap-2">
                        <button
                          type="button"
                          disabled={busy || !draftConduct.trim()}
                          onClick={async () => {
                            if (await onDecideSuggestion(patient.id, "edited", draftConduct)) setIsEditingConduct(false);
                          }}
                          className="btn btn-primary"
                        >
                          Salvar conduta editada
                        </button>
                        <button type="button" onClick={() => setIsEditingConduct(false)} className="btn btn-ghost">
                          Cancelar
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Conduta registrada + envio do plano (RF12 & RF13) */}
                  <div className="space-y-2 border-t border-line pt-4">
                    <p className="eyebrow">
                      {patient.decisaoProfissional === "pending"
                        ? "Rascunho sugerido (ainda sem decisão do profissional)"
                        : "Conduta registrada pelo profissional"}
                    </p>
                    <p className="text-sm bg-canvas/60 p-3 rounded-lg text-ink leading-relaxed">
                      {patient.condutaEditada || "Sugestão recusada. Use “Editar conduta” para registrar a sua."}
                    </p>

                    {planDraft ? (
                      <div className="space-y-3 rounded-xl border border-emerald-300 bg-emerald-50/40 p-4">
                        <p className="text-sm font-semibold text-emerald-900">
                          Revise o plano em linguagem simples antes de enviar
                        </p>
                        <label className="block space-y-1">
                          <span className="label">Resumo para o paciente</span>
                          <textarea
                            aria-label="Resumo para o paciente"
                            rows={4}
                            value={planDraft.resumoSimples}
                            onChange={(e) => setPlanDraft({ ...planDraft, resumoSimples: e.target.value })}
                            className="input leading-relaxed"
                          />
                        </label>
                        <label className="block space-y-1">
                          <span className="label">Lembretes (um por linha)</span>
                          <textarea
                            rows={3}
                            value={planDraft.lembretes.join("\n")}
                            onChange={(e) => setPlanDraft({ ...planDraft, lembretes: e.target.value.split("\n") })}
                            className="input"
                          />
                        </label>
                        <div>
                          <span className="label">Sinais de alerta (fixos)</span>
                          <ul className="list-disc pl-4 text-xs text-red-900 mt-1">
                            {planDraft.sinaisAlerta.map((item) => (
                              <li key={item}>{item}</li>
                            ))}
                          </ul>
                        </div>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            disabled={busy || !planDraft.resumoSimples.trim()}
                            onClick={async () => {
                              const plan = {
                                ...planDraft,
                                lembretes: planDraft.lembretes.map((x) => x.trim()).filter(Boolean),
                              };
                              if (await onFinalizeAndSendPlan(patient.id, plan)) setPlanDraft(null);
                            }}
                            className="btn btn-primary flex-1"
                          >
                            <Send className="w-4 h-4" />
                            Enviar plano ao paciente
                          </button>
                          <button type="button" onClick={() => setPlanDraft(null)} className="btn btn-ghost">
                            Cancelar
                          </button>
                        </div>
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={!canFinalize || busy}
                        onClick={async () => setPlanDraft(await onPreviewPlan(patient.id))}
                        className="btn btn-primary w-full py-3"
                      >
                        <Send className="w-4 h-4" />
                        {patient.planoPosConsulta.enviado
                          ? "Plano já enviado (revisar e reenviar)"
                          : "Finalizar atendimento e enviar plano ao paciente"}
                      </button>
                    )}
                    {!canFinalize && !evalResult.redFlagAtivo && (
                      <p className="text-xs text-muted text-center">
                        Aprove ou edite a conduta antes de enviar o plano ao paciente (RN04).
                      </p>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ABA 3: AUDITORIA (RF15) */}
          {activeTab === "auditoria" && (
            <div className="p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="card-title">Trilha de auditoria das decisões e alertas (RF15)</h4>
                {auditIntact !== null && (
                  <span
                    className={`chip ${auditIntact ? "bg-emerald-100 text-emerald-800" : "bg-red-100 text-red-800"}`}
                  >
                    <ShieldCheck className="w-3.5 h-3.5" />
                    {auditIntact ? "Cadeia de registros íntegra" : "Falha de integridade na trilha"}
                  </span>
                )}
              </div>
              <ol className="relative max-h-[520px] overflow-y-auto pr-1 space-y-0">
                {auditLog.map((ev) => {
                  const dot =
                    ev.severidade === "critical"
                      ? "bg-red-600"
                      : ev.severidade === "warning"
                      ? "bg-amber-500"
                      : ev.severidade === "success"
                      ? "bg-emerald-500"
                      : "bg-brand-500";
                  return (
                    <li key={ev.id} className="relative pl-6 pb-4 border-l border-line ml-1.5 last:pb-0">
                      <span className={`absolute -left-[5px] top-1.5 w-2.5 h-2.5 rounded-full ring-2 ring-white ${dot}`} />
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-[11px] text-muted tabular-nums">{ev.timestamp}</span>
                        <span className="text-sm font-semibold text-ink">{ev.acao}</span>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 mt-1">
                        <span className="chip bg-canvas text-muted">{ev.ator}</span>
                        {ev.ruleCode && (
                          <span className="chip font-mono bg-red-50 text-red-800">{ev.ruleCode}</span>
                        )}
                        <span className="text-[11px] text-muted">{ev.pacienteNome}</span>
                      </div>
                      <p className="text-xs text-ink/80 mt-1">{ev.detalhe}</p>
                    </li>
                  );
                })}
              </ol>
            </div>
          )}
        </section>
      </div>

      {/* Zoom da foto do exame */}
      {zoomExamUrl && (
        <div
          className="fixed inset-0 z-50 bg-ink/70 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setZoomExamUrl(null)}
        >
          <div className="relative max-w-xl w-full bg-white rounded-xl overflow-hidden shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              onClick={() => setZoomExamUrl(null)}
              className="absolute top-3 right-3 p-1.5 rounded-full bg-ink/70 text-white hover:bg-ink cursor-pointer"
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
