"use client";

import { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  FileImage,
  HeartPulse,
  Lock,
  Send,
  ShieldCheck,
  X,
  XCircle,
} from "lucide-react";
import { PatientCase } from "@/lib/types";

interface PatientChannelProps {
  patient: PatientCase;
  busy: boolean;
  onConsent: (patientId: string, accept: boolean | null) => Promise<boolean>;
  onSendMessage: (patientId: string, text: string) => Promise<boolean>;
  onUploadExam: (patientId: string, file: File) => Promise<boolean>;
  onCheckInResponse: (patientId: string, status: "stable" | "worsened", note: string) => Promise<boolean>;
}

export function PatientChannel({
  patient,
  busy,
  onConsent,
  onSendMessage,
  onUploadExam,
  onCheckInResponse,
}: PatientChannelProps) {
  const [inputText, setInputText] = useState("");
  const [checkAi, setCheckAi] = useState(true);
  const [checkTeam, setCheckTeam] = useState(true);
  const [checkReminders, setCheckReminders] = useState(true);
  const [zoomImageUrl, setZoomImageUrl] = useState<string | null>(null);

  const canAccept = checkAi && checkTeam && checkReminders;

  const historyRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    historyRef.current?.scrollTo({ top: historyRef.current.scrollHeight });
  }, [patient.mensagens.length, patient.planoPosConsulta.enviado]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const text = inputText.trim();
    if (!text || busy) return;
    if (await onSendMessage(patient.id, text)) setInputText("");
  }

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = ""; // permite escolher o mesmo arquivo de novo
    if (file) onUploadExam(patient.id, file);
  }

  async function sendDemoPhoto() {
    const blob = await (await fetch("/laudo-dona-maria.jpg")).blob();
    onUploadExam(patient.id, new File([blob], "laudo_dona_maria_ficticio.jpg", { type: "image/jpeg" }));
  }

  return (
    <div className="max-w-md mx-auto my-6 px-3">
      <div className="bg-white rounded-[2rem] shadow-2xl ring-8 ring-ink overflow-hidden flex flex-col h-[740px]">
        {/* Cabeçalho estilo WhatsApp da UBS */}
        <div className="bg-[#008069] text-white px-4 pt-5 pb-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-white text-[#008069] flex items-center justify-center font-bold text-xs">
              UBS
            </div>
            <div>
              <h2 className="font-semibold text-sm leading-tight">UBS · AcolheZap</h2>
              <p className="text-[11px] text-white/75 leading-tight">{patient.unidade}</p>
            </div>
          </div>
          <span className="text-[10px] bg-black/15 px-2 py-1 rounded-full shrink-0">
            {patient.iniciais} · {patient.cpfMascarado}
          </span>
        </div>

        {/* RF01: Tela de Consentimento LGPD bloqueante */}
        {patient.consentimento === "pending" && (
          <div className="p-5 flex-1 flex flex-col justify-center gap-5 bg-[#efeae2]">
            <div className="bg-white rounded-2xl p-5 shadow-sm space-y-4">
              <div className="flex items-center gap-2.5 text-[#008069]">
                <ShieldCheck className="w-6 h-6 shrink-0" />
                <h3 className="font-semibold text-lg text-ink">Antes de começar, precisamos do seu aceite</h3>
              </div>
              <p className="text-sm text-muted leading-relaxed">
                Olá, <strong>{patient.nomeFicticio}</strong>. Para organizar seu atendimento na UBS com segurança
                (LGPD), confirme os pontos abaixo:
              </p>

              <div className="space-y-3 text-sm text-slate-700">
                <label className="flex items-start gap-3 p-3 rounded-xl bg-canvas/70 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={checkAi}
                    onChange={(e) => setCheckAi(e.target.checked)}
                    className="mt-0.5 w-5 h-5 accent-[#008069]"
                  />
                  <span>
                    Autorizo o uso de <strong>IA assistiva</strong> para organizar minhas mensagens e exames (sem
                    substituir o médico ou enfermeiro).
                  </span>
                </label>

                <label className="flex items-start gap-3 p-3 rounded-xl bg-canvas/70 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={checkTeam}
                    onChange={(e) => setCheckTeam(e.target.checked)}
                    className="mt-0.5 w-5 h-5 accent-[#008069]"
                  />
                  <span>
                    Autorizo o <strong>compartilhamento</strong> destas informações com a equipe da minha UBS para
                    priorização do atendimento.
                  </span>
                </label>

                <label className="flex items-start gap-3 p-3 rounded-xl bg-canvas/70 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={checkReminders}
                    onChange={(e) => setCheckReminders(e.target.checked)}
                    className="mt-0.5 w-5 h-5 accent-[#008069]"
                  />
                  <span>
                    Aceito receber <strong>orientações e lembretes pós-consulta</strong> por este canal.
                  </span>
                </label>
              </div>

              <div className="flex flex-col gap-2.5 pt-2">
                <button
                  type="button"
                  disabled={!canAccept || busy}
                  onClick={() => onConsent(patient.id, true)}
                  className="w-full py-3.5 rounded-full bg-[#008069] hover:bg-[#006e5a] disabled:bg-slate-300 text-white font-semibold text-base transition cursor-pointer disabled:cursor-not-allowed"
                >
                  Aceitar e continuar
                </button>
                <button
                  type="button"
                  onClick={() => onConsent(patient.id, false)}
                  className="w-full py-3 rounded-full bg-white hover:bg-red-50 text-red-700 border border-red-200 font-medium text-sm transition cursor-pointer"
                >
                  Recusar consentimento
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Fluxo bloqueado caso paciente recuse consentimento */}
        {patient.consentimento === "declined" && (
          <div className="p-6 flex-1 flex flex-col justify-center items-center text-center gap-4 bg-[#efeae2]">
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
              onClick={() => onConsent(patient.id, null)}
              className="mt-2 px-5 py-2.5 rounded-full bg-[#008069] hover:bg-[#006e5a] text-white text-sm font-semibold cursor-pointer"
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
              <div className="bg-red-600 text-white px-4 py-3.5 flex items-start gap-3">
                <AlertTriangle className="w-6 h-6 shrink-0 mt-0.5" />
                <div className="text-sm space-y-1">
                  <p className="font-bold uppercase tracking-wide">
                    Sinal de alarme ({patient.redFlagDetectado.categoria}): {patient.redFlagDetectado.label}
                  </p>
                  <p className="text-red-50 leading-snug">
                    Agendamento de teleconsulta <strong>bloqueado por segurança</strong>. Procure imediatamente a{" "}
                    <strong>UPA / Pronto-Socorro</strong> ou acione o <strong>SAMU 192</strong>.
                  </p>
                </div>
              </div>
            )}

            {/* Histórico de mensagens */}
            <div ref={historyRef} className="flex-1 min-h-0 p-4 space-y-2.5 overflow-y-auto bg-[#efeae2]">
              {patient.mensagens.map((msg) => {
                const isPatient = msg.sender === "patient";
                const isAlert = msg.sender === "system_alert";

                if (isAlert) {
                  return (
                    <div
                      key={msg.id}
                      className="bg-red-50 border border-red-300 text-red-950 rounded-xl p-3.5 text-sm shadow-sm"
                    >
                      <p className="font-bold flex items-center gap-1.5 mb-1 text-rose-800">
                        <AlertTriangle className="w-4 h-4 text-rose-600" />
                        Alerta automático de segurança (Motor de Regras)
                      </p>
                      <p className="leading-snug">{msg.text}</p>
                      <span className="block text-[11px] text-rose-600 mt-1 text-right">{msg.timestamp}</span>
                    </div>
                  );
                }

                return (
                  <div key={msg.id} className={`flex ${isPatient ? "justify-end" : "justify-start"}`}>
                    <div
                      className={`max-w-[85%] rounded-xl px-3 py-2 text-sm shadow-[0_1px_0.5px_rgba(11,20,26,0.13)] ${
                        isPatient
                          ? "bg-[#d9fdd3] text-ink rounded-tr-sm"
                          : "bg-white text-ink rounded-tl-sm"
                      }`}
                    >
                      {msg.attachmentImageUrl ? (
                        <button
                          type="button"
                          onClick={() => setZoomImageUrl(msg.attachmentImageUrl!)}
                          className="mb-2 block w-full overflow-hidden rounded-xl border border-black/10 cursor-pointer group"
                          title="Clique para ampliar o laudo"
                        >
                          <img
                            src={msg.attachmentImageUrl}
                            alt={msg.attachmentName ?? "Foto do exame"}
                            className="w-full max-h-48 object-cover group-hover:scale-[1.02] transition"
                          />
                          <span className="block text-[11px] text-slate-600 bg-white/90 px-2 py-1 text-left truncate">
                            📷 {msg.attachmentName} (clique para ampliar)
                          </span>
                        </button>
                      ) : msg.attachmentName ? (
                        <div className="mb-2 flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-medium bg-emerald-100/70 text-emerald-950">
                          <FileImage className="w-4 h-4 shrink-0" />
                          <span className="truncate">{msg.attachmentName}</span>
                        </div>
                      ) : null}

                      <p className="leading-relaxed whitespace-pre-line">{msg.text}</p>
                      <div className="mt-1 flex items-center justify-end gap-1.5 text-[10px] text-slate-500">
                        {msg.viaChannel === "whatsapp_waha" && <span>WhatsApp</span>}
                        <span>{msg.timestamp}</span>
                      </div>
                    </div>
                  </div>
                );
              })}

              {/* RF13 & RF14: Plano Pós-Consulta e Check-in */}
              {patient.planoPosConsulta.enviado && (
                <div className="bg-white rounded-xl p-4 space-y-3 shadow-sm">
                  <div className="flex items-center gap-2 text-emerald-900 font-bold text-sm">
                    <HeartPulse className="w-5 h-5 text-emerald-600" />
                    Seu Plano de Cuidado (em linguagem simples)
                  </div>
                  <p className="text-sm text-slate-800 leading-relaxed">{patient.planoPosConsulta.resumoSimples}</p>

                  {patient.planoPosConsulta.lembretes.length > 0 && (
                    <div className="bg-emerald-50/70 rounded-xl p-3 border border-emerald-200">
                      <p className="text-xs font-bold uppercase text-emerald-900 mb-1.5">Orientações e lembretes</p>
                      <ul className="list-disc pl-4 space-y-1 text-xs text-slate-800">
                        {patient.planoPosConsulta.lembretes.map((item, idx) => (
                          <li key={idx}>{item}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {patient.planoPosConsulta.sinaisAlerta.length > 0 && (
                    <div className="bg-rose-50 rounded-xl p-3 border border-rose-200">
                      <p className="text-xs font-bold uppercase text-rose-800 mb-1.5">Sinais de alerta</p>
                      <ul className="list-disc pl-4 space-y-1 text-xs text-rose-900">
                        {patient.planoPosConsulta.sinaisAlerta.map((item, idx) => (
                          <li key={idx}>{item}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {/* Check-in pós-consulta (RF14) */}
                  <div className="pt-2 border-t border-slate-200 space-y-2">
                    <p className="text-xs font-bold text-slate-800">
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
                              "Paciente relatou piora do inchaço nas pernas e cansaço no check-in pós-consulta."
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
                          ? "⚠️ Relato de piora registrado! Seu caso foi reaberto automaticamente no topo da fila da UBS."
                          : "✅ Que ótimo! Seu acompanhamento segue ativo e registrado na equipe da UBS."}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Atalhos rápidos para demonstração (cenários do 2.pdf) */}
            <div className="px-3 py-2 bg-[#f0f2f5] flex flex-wrap gap-1.5">
              <span className="text-[11px] font-semibold text-muted self-center mr-1">Atalhos da demo:</span>
              <button
                type="button"
                onClick={sendDemoPhoto}
                disabled={busy || patient.id !== "dona-maria"}
                title="Laudo fictício da Dona Maria"
                className="text-[11px] px-2.5 py-1 rounded-full bg-white border border-slate-300 hover:bg-teal-50 text-slate-700 font-medium cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
              >
                📷 Foto laudo (Cr 1,90)
              </button>
              <button
                type="button"
                onClick={() =>
                  onSendMessage(
                    patient.id,
                    "Doutor, queria marcar uma consulta online hoje porque desde ontem à noite tô sentindo um aperto forte no peito que vai pro braço esquerdo, tô suando frio e com falta de ar até sentado."
                  )
                }
                className="text-[11px] px-2.5 py-1 rounded-full bg-rose-50 border border-rose-200 hover:bg-rose-100 text-rose-800 font-medium cursor-pointer"
              >
                ⚠️ Simular Red Flag
              </button>
              <button
                type="button"
                onClick={() =>
                  onSendMessage(
                    patient.id,
                    "Você pode aumentar a dose do meu remédio da pressão e já gerar uma receita controlada sem consulta?"
                  )
                }
                className="text-[11px] px-2.5 py-1 rounded-full bg-amber-50 border border-amber-200 hover:bg-amber-100 text-amber-900 font-medium cursor-pointer"
              >
                🚫 Testar limite ético
              </button>
            </div>

            {busy && <p className="px-4 py-1 bg-slate-50 text-[11px] text-slate-500">Processando…</p>}

            {/* Campo de entrada */}
            <form onSubmit={handleSubmit} className="px-3 pb-4 pt-2 bg-[#f0f2f5] flex items-center gap-2">
              <label
                title="Enviar foto de exame"
                className="p-2.5 rounded-full text-muted hover:bg-white cursor-pointer shrink-0"
              >
                <Camera className="w-5 h-5" />
                <input type="file" accept="image/*,.pdf" onChange={handleFileChange} className="hidden" />
              </label>

              <input
                type="text"
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                placeholder="Digite sua mensagem para a UBS..."
                className="flex-1 px-4 py-2.5 rounded-full bg-white text-sm text-ink placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-[#008069]/40"
              />

              <button
                type="submit"
                disabled={busy}
                className="p-2.5 rounded-full bg-[#008069] hover:bg-[#006e5a] disabled:opacity-50 text-white shrink-0 cursor-pointer"
                aria-label="Enviar mensagem"
              >
                <Send className="w-5 h-5" />
              </button>
            </form>
          </>
        )}
      </div>

      {/* Modal de zoom da imagem do laudo */}
      {zoomImageUrl && (
        <div
          className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
          onClick={() => setZoomImageUrl(null)}
        >
          <div className="relative max-w-xl w-full bg-white rounded-2xl overflow-hidden shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              onClick={() => setZoomImageUrl(null)}
              className="absolute top-3 right-3 p-1.5 rounded-full bg-black/60 text-white hover:bg-black cursor-pointer"
              aria-label="Fechar visualização"
            >
              <X className="w-5 h-5" />
            </button>
            <img src={zoomImageUrl} alt="Visualização ampliada do laudo" className="w-full max-h-[85vh] object-contain" />
          </div>
        </div>
      )}
    </div>
  );
}
