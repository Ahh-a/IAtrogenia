"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { LogOut, MessageSquare, RotateCcw, Sparkles, Stethoscope, Wifi, WifiOff, X } from "lucide-react";
import { PatientChannel } from "@/components/PatientChannel";
import { ProfessionalPanel } from "@/components/ProfessionalPanel";
import { LoginScreen } from "@/components/LoginScreen";
import { RegulatoryBanner } from "@/components/RegulatoryBanner";
import { api, ApiError, API_BASE, session } from "@/lib/api";
import { AuditEvent, HealthStatus, PatientCase } from "@/lib/types";

/** Intervalo para a tela enxergar o que chegou por outro canal (outra aba ou WhatsApp). */
const POLL_MS = 4000;

export default function HomePage() {
  const [viewMode, setViewMode] = useState<"patient" | "professional">("professional");
  const [patients, setPatients] = useState<PatientCase[]>([]);
  const [selectedPatientId, setSelectedPatientId] = useState("dona-maria");
  const [auditLog, setAuditLog] = useState<AuditEvent[]>([]);
  const [auditIntact, setAuditIntact] = useState<boolean | null>(null);
  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [needLogin, setNeedLogin] = useState(false);
  // descarta respostas de atualização que ficaram velhas por causa de uma ação mais nova
  const version = useRef(0);

  const refresh = useCallback(async () => {
    const started = version.current;
    let status: HealthStatus;
    try {
      status = await api.health();
    } catch {
      setHealth(null);
      return;
    }
    setHealth(status);
    if (status.acessoProtegido && !session.get()) {
      setNeedLogin(true);
      return;
    }
    try {
      const [queue, audit, integrity] = await Promise.all([api.patients(), api.audit(), api.auditIntegrity()]);
      if (started !== version.current) return;
      setNeedLogin(false);
      setPatients(queue);
      setAuditLog(audit);
      setAuditIntact(integrity.integra);
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) {
        session.clear();
        setNeedLogin(true);
      }
    }
  }, []);

  const login = useCallback(
    async (password: string): Promise<string | null> => {
      try {
        session.set((await api.login(password)).token);
      } catch (e) {
        return e instanceof ApiError ? e.message : "Não foi possível entrar.";
      }
      await refresh();
      return null;
    },
    [refresh]
  );

  function logout() {
    session.clear();
    setPatients([]);
    setAuditLog([]);
    setNeedLogin(true);
  }

  useEffect(() => {
    refresh();
    const timer = setInterval(refresh, POLL_MS);
    return () => clearInterval(timer);
  }, [refresh]);

  /** Executa uma ação no servidor e recarrega fila e auditoria. Devolve false se falhou. */
  const run = useCallback(
    async (action: () => Promise<unknown>): Promise<boolean> => {
      version.current += 1;
      setBusy(true);
      setError(null);
      try {
        await action();
        return true;
      } catch (e) {
        if (e instanceof ApiError && e.status === 401) session.clear();
        setError(e instanceof ApiError ? e.message : "Não foi possível concluir a ação.");
        return false;
      } finally {
        version.current += 1;
        await refresh();
        setBusy(false);
      }
    },
    [refresh]
  );

  const selectedPatient = patients.find((p) => p.id === selectedPatientId) ?? patients[0];

  function resetDemo(blank: boolean) {
    setSelectedPatientId("dona-maria");
    run(() => api.resetDemo(blank));
  }

  return (
    <div className="min-h-screen flex flex-col">
      {/* RNF01: Banner regulatório fixo em todas as telas */}
      <RegulatoryBanner />

      <header className="bg-brand-800 text-white sticky top-0 z-20 shadow-md">
        <div className="max-w-7xl mx-auto px-3 sm:px-4 h-16 flex items-center justify-between gap-2 sm:gap-4">
          {/* Marca */}
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 shrink-0 rounded-lg bg-white text-brand-800 font-bold flex items-center justify-center text-xs" title="AcolheZap">
              AZ
            </div>
            <div className="min-w-0 hidden sm:block">
              <h1 className="font-semibold text-base leading-tight">AcolheZap</h1>
              <p className="text-[11px] text-white/70 truncate">IA Med Challenge · Equipe IAtrogenia</p>
            </div>
          </div>

          {/* Alternância entre as duas telas */}
          <nav className="flex items-center bg-white/10 p-1 rounded-lg" aria-label="Telas da demonstração">
            <button
              type="button"
              onClick={() => setViewMode("patient")}
              aria-pressed={viewMode === "patient"}
              className={`px-3 py-1.5 rounded-md text-sm font-semibold flex items-center gap-2 transition cursor-pointer ${
                viewMode === "patient" ? "bg-white text-brand-800 shadow-sm" : "text-white/80 hover:text-white"
              }`}
            >
              <MessageSquare className="w-4 h-4" />
              <span className="hidden md:inline">Canal do Paciente (WhatsApp)</span>
              <span className="md:hidden">Paciente</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode("professional")}
              aria-pressed={viewMode === "professional"}
              className={`px-3 py-1.5 rounded-md text-sm font-semibold flex items-center gap-2 transition cursor-pointer ${
                viewMode === "professional" ? "bg-white text-brand-800 shadow-sm" : "text-white/80 hover:text-white"
              }`}
            >
              <Stethoscope className="w-4 h-4" />
              <span className="hidden md:inline">Painel do Profissional (PEC)</span>
              <span className="md:hidden">Profissional</span>
            </button>
          </nav>

          {/* Status do servidor + seletor de caso + ações */}
          <div className="flex items-center gap-1.5">
            <span
              title={
                health
                  ? `Modelo ${health.versoes.modelo} · regras ${health.versoes.regras} · WhatsApp ${health.whatsapp}`
                  : `Sem resposta de ${API_BASE}`
              }
              className="hidden lg:inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1.5 rounded-md bg-white/10"
            >
              {health ? <Wifi className="w-3.5 h-3.5 text-emerald-300" /> : <WifiOff className="w-3.5 h-3.5 text-red-300" />}
              {health ? `API no ar · LLM ${health.llm}` : "API fora do ar"}
            </span>

            {viewMode === "patient" && selectedPatient && (
              <select
                value={selectedPatient.id}
                onChange={(e) => setSelectedPatientId(e.target.value)}
                aria-label="Selecionar caso fictício"
                className="text-xs font-medium bg-white text-ink rounded-md px-2 py-1.5 max-w-44"
              >
                {patients.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.nomeFicticio}
                  </option>
                ))}
              </select>
            )}
            <button
              type="button"
              onClick={() => resetDemo(false)}
              disabled={!health || busy || needLogin}
              title="Reiniciar com os casos pré-carregados"
              aria-label="Reiniciar demonstração"
              className="p-2 rounded-md text-white/80 hover:text-white hover:bg-white/10 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => resetDemo(true)}
              disabled={!health || busy || needLogin}
              title="Reiniciar em branco, para demonstrar a jornada ao vivo desde o consentimento"
              aria-label="Reiniciar demonstração em branco"
              className="p-2 rounded-md text-white/80 hover:text-white hover:bg-white/10 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <Sparkles className="w-4 h-4" />
            </button>
            {health?.acessoProtegido && !needLogin && (
              <button
                type="button"
                onClick={logout}
                title="Sair"
                aria-label="Sair"
                className="p-2 rounded-md text-white/80 hover:text-white hover:bg-white/10 cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
        {/* indicador discreto de processamento */}
        <div className={`h-0.5 bg-brand-200 transition-opacity ${busy ? "opacity-100 animate-pulse" : "opacity-0"}`} />
      </header>

      {error && (
        <div role="alert" className="max-w-7xl w-full mx-auto px-4 pt-4">
          <div className="callout border-amber-500 bg-amber-50 text-amber-950 flex items-start justify-between gap-3">
            <span>{error}</span>
            <button type="button" onClick={() => setError(null)} aria-label="Fechar aviso" className="cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      <main className="flex-1" aria-busy={busy}>
        {needLogin && health ? (
          <LoginScreen onLogin={login} />
        ) : !selectedPatient ? (
          <div className="card max-w-lg mx-auto my-12 p-6 text-sm text-muted space-y-3">
            <p className="font-semibold text-ink">{health ? "Carregando…" : "Aguardando o servidor do AcolheZap"}</p>
            {!health && (
              <>
                <p>Inicie o back-end na pasta backend/ e esta tela atualiza sozinha:</p>
                <code className="block bg-canvas rounded-lg p-2.5 text-xs text-ink">
                  .venv\Scripts\python -m uvicorn app.main:app --port 8000
                </code>
              </>
            )}
          </div>
        ) : viewMode === "patient" ? (
          <PatientChannel
            key={selectedPatient.id}
            patient={selectedPatient}
            busy={busy}
            onConsent={(id, accept) => run(() => api.consent(id, accept))}
            onSendMessage={(id, text) => run(() => api.sendMessage(id, text))}
            onUploadExam={(id, file) => run(() => api.uploadExam(id, file))}
            onCheckInResponse={(id, status, note) => run(() => api.checkIn(id, status, note))}
          />
        ) : (
          <ProfessionalPanel
            patients={patients}
            selectedPatientId={selectedPatient.id}
            auditLog={auditLog}
            auditIntact={auditIntact}
            busy={busy}
            onSelectPatient={setSelectedPatientId}
            onUpdateClinicalData={(id, changes) => run(() => api.updateClinicalData(id, changes))}
            onConfirmExam={(id, value, date) => run(() => api.confirmExam(id, value, date))}
            onDecideSuggestion={(id, action, conduct) => run(() => api.decide(id, action, conduct))}
            onPreviewPlan={async (id) => {
              let plan = null;
              await run(async () => (plan = await api.previewPlan(id)));
              return plan;
            }}
            onFinalizeAndSendPlan={(id, plan) => run(() => api.finalize(id, plan))}
          />
        )}
      </main>
    </div>
  );
}
