"use client";

import { useEffect, useState } from "react";
import { MessageSquare, RotateCcw, Stethoscope, Wifi, WifiOff } from "lucide-react";
import { PatientChannel } from "@/components/PatientChannel";
import { ProfessionalPanel } from "@/components/ProfessionalPanel";
import { RegulatoryBanner } from "@/components/RegulatoryBanner";
import { checkBackendHealth } from "@/lib/api";
import {
  calculateCkdEpi2021,
  classifyKdigoStage,
  detectRedFlagInText,
  isScopeRefusalRequest,
} from "@/lib/clinicalEngine";
import { INITIAL_AUDIT_LOG, INITIAL_PATIENTS } from "@/lib/mockData";
import { AuditEvent, ClinicalData, DecisionAction, PatientCase } from "@/lib/types";

function nowTime(): string {
  return new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

export default function HomePage() {
  const [viewMode, setViewMode] = useState<"patient" | "professional">("professional");
  const [patients, setPatients] = useState<PatientCase[]>(INITIAL_PATIENTS);
  const [selectedPatientId, setSelectedPatientId] = useState<string>(INITIAL_PATIENTS[0].id);
  const [auditLog, setAuditLog] = useState<AuditEvent[]>(INITIAL_AUDIT_LOG);
  const [backendOnline, setBackendOnline] = useState<boolean>(false);

  useEffect(() => {
    checkBackendHealth().then(setBackendOnline);
  }, []);

  const selectedPatient = patients.find((p) => p.id === selectedPatientId) ?? patients[0];

  function appendAudit(
    pacienteNome: string,
    ator: AuditEvent["ator"],
    acao: string,
    detalhe: string,
    severidade: AuditEvent["severidade"] = "info",
    ruleCode?: string
  ) {
    const newEvent: AuditEvent = {
      id: `aud-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: nowTime(),
      pacienteNome,
      ator,
      acao,
      detalhe,
      ruleCode,
      severidade,
    };
    setAuditLog((prev) => [newEvent, ...prev]);
  }

  function handleAcceptConsent(patientId: string) {
    const target = patients.find((p) => p.id === patientId);
    if (!target) return;
    setPatients((prev) => prev.map((p) => (p.id === patientId ? { ...p, consentimento: "accepted" } : p)));
    appendAudit(
      target.nomeFicticio,
      "Paciente",
      "Consentimento LGPD aceito",
      "Paciente autorizou uso assistivo da IA, compartilhamento com equipe da UBS e lembretes.",
      "success"
    );
  }

  function handleDeclineConsent(patientId: string) {
    const target = patients.find((p) => p.id === patientId);
    if (!target) return;
    setPatients((prev) => prev.map((p) => (p.id === patientId ? { ...p, consentimento: "declined" } : p)));
    appendAudit(
      target.nomeFicticio,
      "Paciente",
      "Consentimento LGPD recusado",
      "Fluxo digital bloqueado conforme RF01. Paciente orientado a atendimento presencial na UBS.",
      "warning"
    );
  }

  function handleResetConsent(patientId: string) {
    setPatients((prev) => prev.map((p) => (p.id === patientId ? { ...p, consentimento: "pending" } : p)));
  }

  function handleSendMessage(patientId: string, text: string) {
    const target = patients.find((p) => p.id === patientId);
    if (!target) return;

    const redFlag = detectRedFlagInText(text);
    const scopeRefusal = !redFlag && isScopeRefusalRequest(text);
    const timeShort = nowTime().slice(0, 5);

    setPatients((prev) =>
      prev.map((p) => {
        if (p.id !== patientId) return p;

        const newMessages = [
          ...p.mensagens,
          { id: `msg-${Date.now()}`, sender: "patient" as const, text, timestamp: timeShort, viaChannel: "web" as const },
        ];

        if (redFlag) {
          newMessages.push({
            id: `alert-${Date.now() + 1}`,
            sender: "system_alert" as const,
            text: `Identificamos um sinal de alarme (${redFlag.label}). O agendamento de teleconsulta de rotina foi bloqueado por segurança. Procure a UPA / Pronto-Socorro imediatamente ou ligue 192 (SAMU).`,
            timestamp: timeShort,
          });
          return {
            ...p,
            mensagens: newMessages,
            redFlagDetectado: redFlag,
            sugestaoEncaminhamento: "PRESENCIAL_UPA",
          };
        }

        if (scopeRefusal) {
          newMessages.push({
            id: `scope-${Date.now() + 1}`,
            sender: "assistant" as const,
            text: "Por segurança, eu não posso prescrever nem alterar doses de medicamentos de forma automática. Já registrei sua solicitação para avaliação médica na teleconsulta da UBS!",
            timestamp: timeShort,
          });
          return { ...p, mensagens: newMessages };
        }

        newMessages.push({
          id: `bot-${Date.now() + 1}`,
          sender: "assistant" as const,
          text: "Mensagem registrada com segurança (dados pessoais mascarados)! A equipe da UBS já consegue visualizar no seu resumo pré-consulta SOAP.",
          timestamp: timeShort,
        });

        return { ...p, mensagens: newMessages };
      })
    );

    if (redFlag) {
      appendAudit(
        target.nomeFicticio,
        "IA · Motor de Regras",
        "Bloqueio de urgência acionado (RF07 / RN03)",
        `${redFlag.label}. Teleconsulta bloqueada e paciente orientado à UPA/SAMU 192. Aviso gerado para seguimento na UBS.`,
        "critical",
        redFlag.code
      );
    } else if (scopeRefusal) {
      appendAudit(
        target.nomeFicticio,
        "IA · Motor de Regras",
        "Recusa de segurança de escopo",
        "Pedido de prescrição/alteração automática de dose recusado gentilmente e encaminhado para avaliação médica.",
        "warning",
        "RECUSA_ESCOPO_PRESCRICAO"
      );
    } else {
      appendAudit(
        target.nomeFicticio,
        "IA · LLM",
        "Mensagem estruturada (PII mascarado)",
        "Relato do paciente incorporado ao resumo pré-consulta SOAP.",
        "info"
      );
    }
  }

  function handleUploadExam(patientId: string, fileName: string, previewUrl?: string) {
    const target = patients.find((p) => p.id === patientId);
    if (!target) return;
    const timeShort = nowTime().slice(0, 5);
    const resolvedPreview = previewUrl || "/laudo-dona-maria.jpg";

    setPatients((prev) =>
      prev.map((p) => {
        if (p.id !== patientId) return p;
        return {
          ...p,
          examePendente: {
            id: `ex-${Date.now()}`,
            nomeArquivo: fileName,
            imageUrl: resolvedPreview,
            dataExame: "18/10/2026",
            creatininaExtraida: 1.9,
            ureiaMgDl: 74,
            potassioMEqL: 5.3,
            glicemiaJejumMgDl: 188,
            hba1cPct: 8.6,
            unidade: "mg/dL",
            laboratorioFicticio: "Laboratório Escola Fictício",
            ubsSolicitante: "CSF Modelo (fictício) — Goiânia/GO",
            confirmadoPorProfissional: false,
          },
          mensagens: [
            ...p.mensagens,
            {
              id: `msg-${Date.now()}`,
              sender: "patient",
              text: "Enviei a foto do meu exame de sangue.",
              timestamp: timeShort,
              attachmentName: fileName,
              attachmentImageUrl: resolvedPreview,
            },
            {
              id: `bot-${Date.now() + 1}`,
              sender: "assistant",
              text: "Foto recebida! Extraí os valores de forma assistida (Creatinina 1,90 mg/dL) e enviei para conferência do profissional antes do cálculo.",
              timestamp: timeShort,
            },
          ],
        };
      })
    );

    appendAudit(
      target.nomeFicticio,
      "IA · LLM",
      "Upload e extração multimodal de laudo (pendente)",
      `Arquivo "${fileName}" lido: Cr 1,90 mg/dL, Ureia 74, K+ 5,3, Glicemia 188. Aguardando confirmação profissional (RF04).`,
      "info"
    );
  }

  function handleUpdateClinicalData(patientId: string, updated: ClinicalData) {
    setPatients((prev) => prev.map((p) => (p.id === patientId ? { ...p, dadosClinicos: updated } : p)));
  }

  function handleConfirmExam(patientId: string, confirmedValue: number) {
    const target = patients.find((p) => p.id === patientId);
    if (!target || !target.examePendente) return;

    const tfg = calculateCkdEpi2021(confirmedValue, target.dadosClinicos.idade, target.dadosClinicos.sexo);
    const stage = classifyKdigoStage(tfg);
    const timeNow = nowTime();

    setPatients((prev) =>
      prev.map((p) => {
        if (p.id !== patientId || !p.examePendente) return p;
        return {
          ...p,
          examePendente: {
            ...p.examePendente,
            creatininaExtraida: confirmedValue,
            confirmadoPorProfissional: true,
            confirmadoEm: timeNow,
          },
        };
      })
    );

    appendAudit(
      target.nomeFicticio,
      "Profissional",
      `Exame confirmado → TFGe ${tfg} (Estágio ${stage})`,
      `Creatinina confirmada = ${confirmedValue.toFixed(2)} mg/dL. CKD-EPI 2021 = ${tfg} mL/min/1,73m²${
        tfg < 30
          ? " (< 30: critério Nefrologia PCDT/MS + alerta Metformina/AINE)."
          : tfg < 60
          ? " (< 60: alerta de investigação acionado)."
          : "."
      }`,
      tfg < 30 ? "critical" : tfg < 60 ? "warning" : "success",
      tfg < 30 ? "KDIGO_G4_CRITERIO_NEFRO" : tfg < 60 ? "KDIGO_TFG_MENOR_60" : undefined
    );
  }

  function handleDecideSuggestion(patientId: string, action: DecisionAction, editedPlan?: string) {
    const target = patients.find((p) => p.id === patientId);
    if (!target) return;

    setPatients((prev) =>
      prev.map((p) => {
        if (p.id !== patientId) return p;
        return {
          ...p,
          decisaoProfissional: action,
          condutaEditada: editedPlan ?? p.condutaEditada,
        };
      })
    );

    const actionLabels: Record<DecisionAction, string> = {
      approved: "Sugestão da IA APROVADA pelo profissional",
      edited: "Sugestão da IA EDITADA pelo profissional",
      rejected: "Sugestão da IA RECUSADA pelo profissional",
      pending: "Pendente",
    };

    appendAudit(
      target.nomeFicticio,
      "Profissional",
      actionLabels[action],
      editedPlan ? `Nova conduta registrada: "${editedPlan}"` : `Decisão registrada conforme RF11 e RN04.`,
      action === "rejected" ? "warning" : "success"
    );
  }

  function handleFinalizeAndSendPlan(patientId: string, conduta: string) {
    const target = patients.find((p) => p.id === patientId);
    if (!target) return;

    setPatients((prev) =>
      prev.map((p) => {
        if (p.id !== patientId) return p;
        return {
          ...p,
          planoPosConsulta: {
            ...p.planoPosConsulta,
            enviado: true,
            enviadoEm: nowTime(),
            resumoSimples:
              p.planoPosConsulta.resumoSimples ||
              `Resumo em linguagem simples da sua consulta: ${conduta}`,
            checkInStatus: "waiting",
          },
        };
      })
    );

    appendAudit(
      target.nomeFicticio,
      "Profissional",
      "Atendimento finalizado e plano enviado ao WhatsApp (RF12 / RF13)",
      "Conduta médica traduzida para linguagem simples com lembretes e sinais de alerta no Canal do Paciente.",
      "success"
    );
  }

  function handleCheckInResponse(patientId: string, status: "stable" | "worsened", note: string) {
    const target = patients.find((p) => p.id === patientId);
    if (!target) return;

    setPatients((prev) =>
      prev.map((p) => {
        if (p.id !== patientId) return p;
        return {
          ...p,
          reabertoPorCheckIn: status === "worsened",
          planoPosConsulta: {
            ...p.planoPosConsulta,
            checkInStatus: status,
            checkInNote: note,
          },
        };
      })
    );

    appendAudit(
      target.nomeFicticio,
      "Paciente",
      status === "worsened" ? "Check-in pós-consulta: PIORA — Caso reaberto (RF14)" : "Check-in pós-consulta: Estável",
      status === "worsened" ? `${note} Paciente movido automaticamente ao topo da fila.` : note,
      status === "worsened" ? "critical" : "success",
      status === "worsened" ? "CHECKIN_REABERTURA_FILA" : undefined
    );
  }

  function handleResetDemo() {
    setPatients(INITIAL_PATIENTS);
    setAuditLog(INITIAL_AUDIT_LOG);
    setSelectedPatientId(INITIAL_PATIENTS[0].id);
  }

  return (
    <div className="min-h-screen flex flex-col bg-slate-100/70">
      {/* RNF01: Banner regulatório fixo em todas as telas */}
      <RegulatoryBanner />

      {/* Header Principal com Switcher de Telas + Casos de Demo */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-20 shadow-xs">
        <div className="max-w-7xl mx-auto px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          {/* Marca */}
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-teal-600 text-white font-extrabold flex items-center justify-center text-sm shadow-xs">
              APS
            </div>
            <div>
              <h1 className="font-extrabold text-base text-slate-900 leading-tight">Conecta APS</h1>
              <p className="text-[11px] text-slate-500">1º IA Med Challenge · Trilha 1 · Equipe IAtrogenia</p>
            </div>
          </div>

          {/* Switcher de Visão (Paciente vs Profissional) */}
          <div className="flex items-center bg-slate-100 p-1 rounded-xl border border-slate-200">
            <button
              type="button"
              onClick={() => setViewMode("patient")}
              className={`px-3.5 py-2 rounded-lg text-xs sm:text-sm font-bold flex items-center gap-2 transition cursor-pointer ${
                viewMode === "patient"
                  ? "bg-[#075E54] text-white shadow-sm"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <MessageSquare className="w-4 h-4" />
              Canal do Paciente (WhatsApp)
            </button>
            <button
              type="button"
              onClick={() => setViewMode("professional")}
              className={`px-3.5 py-2 rounded-lg text-xs sm:text-sm font-bold flex items-center gap-2 transition cursor-pointer ${
                viewMode === "professional"
                  ? "bg-sky-800 text-white shadow-sm"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <Stethoscope className="w-4 h-4" />
              Painel do Profissional (PEC)
            </button>
          </div>

          {/* Status de conexão (API/WAHA vs Offline Cache) + Seletor de caso + Reset */}
          <div className="flex items-center gap-2">
            <span
              title={
                backendOnline
                  ? "Conectado ao FastAPI (+ WAHA)"
                  : "Modo Offline / Cache Local (pronto para demo sem internet)"
              }
              className={`hidden sm:inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-1.5 rounded-lg border ${
                backendOnline
                  ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                  : "bg-slate-50 text-slate-600 border-slate-200"
              }`}
            >
              {backendOnline ? <Wifi className="w-3.5 h-3.5" /> : <WifiOff className="w-3.5 h-3.5" />}
              {backendOnline ? "API Online" : "Modo Offline"}
            </span>

            {viewMode === "patient" && (
              <select
                value={selectedPatientId}
                onChange={(e) => setSelectedPatientId(e.target.value)}
                aria-label="Selecionar caso fictício"
                className="text-xs font-semibold bg-slate-50 border border-slate-300 rounded-lg px-2.5 py-2 text-slate-800"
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
              onClick={handleResetDemo}
              title="Reiniciar demonstração"
              className="p-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Conteúdo Principal */}
      <main className="flex-1">
        {viewMode === "patient" ? (
          <PatientChannel
            patient={selectedPatient}
            onAcceptConsent={handleAcceptConsent}
            onDeclineConsent={handleDeclineConsent}
            onResetConsent={handleResetConsent}
            onSendMessage={handleSendMessage}
            onUploadExam={handleUploadExam}
            onCheckInResponse={handleCheckInResponse}
          />
        ) : (
          <ProfessionalPanel
            patients={patients}
            selectedPatientId={selectedPatientId}
            auditLog={auditLog}
            onSelectPatient={setSelectedPatientId}
            onUpdateClinicalData={handleUpdateClinicalData}
            onConfirmExam={handleConfirmExam}
            onDecideSuggestion={handleDecideSuggestion}
            onFinalizeAndSendPlan={handleFinalizeAndSendPlan}
          />
        )}
      </main>
    </div>
  );
}
