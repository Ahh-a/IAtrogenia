"use client";

import { useState } from "react";
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  FileImage,
  HeartPulse,
  Lock,
  Send,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import { PatientCase } from "@/lib/types";

interface PatientChannelProps {
  patient: PatientCase;
  onAcceptConsent: (patientId: string) => void;
  onDeclineConsent: (patientId: string) => void;
  onResetConsent: (patientId: string) => void;
  onSendMessage: (patientId: string, text: string) => void;
  onUploadExam: (patientId: string, fileName: string) => void;
  onCheckInResponse: (patientId: string, status: "stable" | "worsened", note: string) => void;
}

export function PatientChannel({
  patient,
  onAcceptConsent,
  onDeclineConsent,
  onResetConsent,
  onSendMessage,
  onUploadExam,
  onCheckInResponse,
}: PatientChannelProps) {
  const [inputText, setInputText] = useState("");
  const [checkAi, setCheckAi] = useState(true);
  const [checkTeam, setCheckTeam] = useState(true);
  const [checkReminders, setCheckReminders] = useState(true);

  const canAccept = checkAi && checkTeam && checkReminders;

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!inputText.trim()) return;
    onSendMessage(patient.id, inputText.trim());
    setInputText("");
  }

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (file) {
      onUploadExam(patient.id, file.name);
    }
  }

  return (
    <div className="max-w-lg mx-auto my-6 px-3">
      <div className="bg-white rounded-3xl shadow-xl border border-slate-200 overflow-hidden flex flex-col min-h-[680px]">
        {/* Cabeçalho estilo mensageiro da UBS */}
        <div className="bg-teal-700 text-white px-5 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-full bg-teal-500/40 border border-teal-300/50 flex items-center justify-center font-bold text-base">
              UBS
            </div>
            <div>
              <h2 className="font-semibold text-base leading-tight">Conecta APS · Canal do Paciente</h2>
              <p className="text-xs text-teal-100">{patient.unidade}</p>
            </div>
          </div>
          <span className="text-[11px] bg-teal-800/80 px-2.5 py-1 rounded-full border border-teal-500/40">
            {patient.iniciais} · {patient.cpfMascarado}
          </span>
        </div>

        {/* RF01: Tela de Consentimento LGPD bloqueante */}
        {patient.consentimento === "pending" && (
          <div className="p-6 flex-1 flex flex-col justify-center gap-5 bg-slate-50">
            <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-sm space-y-4">
              <div className="flex items-center gap-2.5 text-teal-800">
                <ShieldCheck className="w-6 h-6 shrink-0" />
                <h3 className="font-bold text-lg">Antes de começar, precisamos do seu aceite</h3>
              </div>
              <p className="text-sm text-slate-600 leading-relaxed">
                Olá, <strong>{patient.nomeFicticio}</strong>. Para organizar seu atendimento na UBS com segurança
                (LGPD), confirme os pontos abaixo:
              </p>

              <div className="space-y-3 text-sm text-slate-700">
                <label className="flex items-start gap-3 p-3 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={checkAi}
                    onChange={(e) => setCheckAi(e.target.checked)}
                    className="mt-0.5 w-5 h-5 accent-teal-600"
                  />
                  <span>
                    Autorizo o uso de <strong>IA assistiva</strong> para organizar minhas mensagens e exames (sem
                    substituir o médico ou enfermeiro).
                  </span>
                </label>

                <label className="flex items-start gap-3 p-3 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={checkTeam}
                    onChange={(e) => setCheckTeam(e.target.checked)}
                    className="mt-0.5 w-5 h-5 accent-teal-600"
                  />
                  <span>
                    Autorizo o <strong>compartilhamento</strong> destas informações com a equipe da minha UBS para
                    priorização do atendimento.
                  </span>
                </label>

                <label className="flex items-start gap-3 p-3 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={checkReminders}
                    onChange={(e) => setCheckReminders(e.target.checked)}
                    className="mt-0.5 w-5 h-5 accent-teal-600"
                  />
                  <span>
                    Aceito receber <strong>orientações e lembretes pós-consulta</strong> por este canal.
                  </span>
                </label>
              </div>

              <div className="flex flex-col gap-2.5 pt-2">
                <button
                  type="button"
                  disabled={!canAccept}
                  onClick={() => onAcceptConsent(patient.id)}
                  className="w-full py-3.5 rounded-xl bg-teal-600 hover:bg-teal-700 disabled:bg-slate-300 text-white font-semibold text-base transition cursor-pointer disabled:cursor-not-allowed"
                >
                  Aceitar e continuar
                </button>
                <button
                  type="button"
                  onClick={() => onDeclineConsent(patient.id)}
                  className="w-full py-3 rounded-xl bg-white hover:bg-rose-50 text-rose-700 border border-rose-200 font-medium text-sm transition cursor-pointer"
                >
                  Recusar consentimento
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Fluxo bloqueado caso paciente recuse consentimento */}
        {patient.consentimento === "declined" && (
          <div className="p-6 flex-1 flex flex-col justify-center items-center text-center gap-4 bg-slate-50">
            <div className="w-14 h-14 rounded-full bg-rose-100 text-rose-700 flex items-center justify-center">
              <Lock className="w-7 h-7" />
            </div>
            <h3 className="font-bold text-lg text-slate-900">Atendimento digital não iniciado</h3>
            <p className="text-sm text-slate-600 max-w-sm">
              Sem o seu consentimento (LGPD), o sistema não coleta nem envia suas informações. Você pode procurar
              atendimento presencial diretamente na sua UBS.
            </p>
            <button
              type="button"
              onClick={() => onResetConsent(patient.id)}
              className="mt-2 px-5 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-sm font-semibold cursor-pointer"
            >
              Revisar termo de consentimento
            </button>
          </div>
        )}

        {/* Chat ativo após aceite */}
        {patient.consentimento === "accepted" && (
          <>
            {/* Alerta vermelho bloqueante se houver sinal de alarme (RF07 / RN03) */}
            {patient.redFlagDetectado && (
              <div className="bg-rose-600 text-white px-5 py-4 flex items-start gap-3">
                <AlertTriangle className="w-6 h-6 shrink-0 mt-0.5" />
                <div className="text-sm space-y-1">
                  <p className="font-bold uppercase tracking-wide">
                    Sinal de alarme identificado: {patient.redFlagDetectado}
                  </p>
                  <p className="text-rose-100 leading-snug">
                    A teleconsulta de rotina foi <strong>bloqueada por segurança</strong>. Procure imediatamente a{" "}
                    <strong>UPA mais próxima</strong> ou ligue para o <strong>SAMU 192</strong>.
                  </p>
                </div>
              </div>
            )}

            {/* Histórico de mensagens */}
            <div className="flex-1 p-4 space-y-3 overflow-y-auto bg-[#efeae2]/50 max-h-[430px]">
              {patient.mensagens.map((msg) => {
                const isPatient = msg.sender === "patient";
                const isAlert = msg.sender === "system_alert";

                if (isAlert) {
                  return (
                    <div
                      key={msg.id}
                      className="bg-rose-50 border border-rose-300 text-rose-900 rounded-2xl p-3.5 text-sm shadow-sm"
                    >
                      <p className="font-semibold flex items-center gap-1.5 mb-1">
                        <AlertTriangle className="w-4 h-4 text-rose-600" />
                        Alerta automático de segurança (Motor de Regras)
                      </p>
                      <p>{msg.text}</p>
                      <span className="block text-[11px] text-rose-600 mt-1 text-right">{msg.timestamp}</span>
                    </div>
                  );
                }

                return (
                  <div key={msg.id} className={`flex ${isPatient ? "justify-end" : "justify-start"}`}>
                    <div
                      className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-sm shadow-sm ${
                        isPatient
                          ? "bg-teal-600 text-white rounded-br-sm"
                          : "bg-white text-slate-800 border border-slate-200 rounded-bl-sm"
                      }`}
                    >
                      {msg.attachmentName && (
                        <div
                          className={`mb-2 flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-medium ${
                            isPatient ? "bg-teal-700/70 text-teal-50" : "bg-slate-100 text-slate-700"
                          }`}
                        >
                          <FileImage className="w-4 h-4 shrink-0" />
                          <span className="truncate">{msg.attachmentName}</span>
                        </div>
                      )}
                      <p className="leading-relaxed">{msg.text}</p>
                      <span
                        className={`block text-[10px] mt-1 text-right ${
                          isPatient ? "text-teal-100" : "text-slate-400"
                        }`}
                      >
                        {msg.timestamp}
                      </span>
                    </div>
                  </div>
                );
              })}

              {/* RF13 & RF14: Plano Pós-Consulta e Check-in */}
              {patient.planoPosConsulta.enviado && (
                <div className="bg-emerald-50 border-2 border-emerald-300 rounded-2xl p-4 space-y-3 shadow-sm">
                  <div className="flex items-center gap-2 text-emerald-900 font-bold text-sm">
                    <HeartPulse className="w-5 h-5 text-emerald-700" />
                    Seu Plano de Cuidado (em linguagem simples)
                  </div>
                  <p className="text-sm text-emerald-950 leading-relaxed">{patient.planoPosConsulta.resumoSimples}</p>

                  {patient.planoPosConsulta.lembretes.length > 0 && (
                    <div className="bg-white/80 rounded-xl p-3 border border-emerald-200">
                      <p className="text-xs font-bold uppercase text-emerald-800 mb-1.5">Lembretes importantes</p>
                      <ul className="list-disc pl-4 space-y-1 text-xs text-slate-700">
                        {patient.planoPosConsulta.lembretes.map((item, idx) => (
                          <li key={idx}>{item}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {patient.planoPosConsulta.sinaisAlerta.length > 0 && (
                    <div className="bg-rose-50 rounded-xl p-3 border border-rose-200">
                      <p className="text-xs font-bold uppercase text-rose-800 mb-1.5">Quando procurar ajuda</p>
                      <ul className="list-disc pl-4 space-y-1 text-xs text-rose-900">
                        {patient.planoPosConsulta.sinaisAlerta.map((item, idx) => (
                          <li key={idx}>{item}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {/* Check-in pós-consulta (RF14) */}
                  <div className="pt-2 border-t border-emerald-200 space-y-2">
                    <p className="text-xs font-bold text-emerald-900">
                      Check-in pós-consulta: como você está se sentindo agora?
                    </p>
                    {patient.planoPosConsulta.checkInStatus === "waiting" ? (
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            onCheckInResponse(patient.id, "stable", "Paciente relatou estar estável e seguindo o plano.")
                          }
                          className="py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <CheckCircle2 className="w-4 h-4" />
                          Estou bem
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onCheckInResponse(
                              patient.id,
                              "worsened",
                              "Paciente relatou piora do inchaço nas pernas e cansaço no check-in."
                            )
                          }
                          className="py-2.5 px-3 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <XCircle className="w-4 h-4" />
                          Piorei / sintomas
                        </button>
                      </div>
                    ) : (
                      <div
                        className={`text-xs font-medium px-3 py-2 rounded-xl ${
                          patient.planoPosConsulta.checkInStatus === "worsened"
                            ? "bg-rose-100 text-rose-900 border border-rose-300"
                            : "bg-emerald-100 text-emerald-900 border border-emerald-300"
                        }`}
                      >
                        {patient.planoPosConsulta.checkInStatus === "worsened"
                          ? "⚠️ Relato de piora registrado! Seu caso foi reaberto no topo da fila da equipe da UBS."
                          : "✅ Que ótimo! Seu acompanhamento continua ativo e registrado."}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Atalhos rápidos para demonstração (facilita o pitch!) */}
            <div className="px-4 py-2 bg-slate-50 border-t border-slate-200 flex flex-wrap gap-1.5">
              <span className="text-[11px] font-semibold text-slate-500 self-center mr-1">Atalhos demo:</span>
              <button
                type="button"
                onClick={() => onUploadExam(patient.id, "laudo_creatinina_ficticio_1.45.png")}
                className="text-[11px] px-2.5 py-1 rounded-full bg-white border border-slate-300 hover:bg-teal-50 text-slate-700 font-medium cursor-pointer"
              >
                + Enviar laudo fictício
              </button>
              <button
                type="button"
                onClick={() =>
                  onSendMessage(patient.id, "Estou sentindo uma dor no peito muito forte e falta de ar súbita agora.")
                }
                className="text-[11px] px-2.5 py-1 rounded-full bg-rose-50 border border-rose-200 hover:bg-rose-100 text-rose-800 font-medium cursor-pointer"
              >
                ⚠️ Simular sinal de alarme
              </button>
            </div>

            {/* Campo de entrada */}
            <form onSubmit={handleSubmit} className="p-3 bg-white border-t border-slate-200 flex items-center gap-2">
              <label
                title="Enviar foto de exame"
                className="p-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer shrink-0"
              >
                <Camera className="w-5 h-5" />
                <input type="file" accept="image/*,.pdf" onChange={handleFileChange} className="hidden" />
              </label>

              <input
                type="text"
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                placeholder="Escreva sua mensagem para a UBS..."
                className="flex-1 px-4 py-2.5 rounded-xl bg-slate-100 text-sm text-slate-900 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-teal-500"
              />

              <button
                type="submit"
                className="p-2.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white shrink-0 cursor-pointer"
                aria-label="Enviar mensagem"
              >
                <Send className="w-5 h-5" />
              </button>
            </form>
          </>
        )}
      </div>
    </div>
  );
}
