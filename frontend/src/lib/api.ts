/**
 * Camada de integração com o back-end FastAPI.
 * O servidor é a única fonte de verdade: o front não calcula risco, TFG nem alertas.
 */

import { AuditEvent, ClinicalData, DecisionAction, HealthStatus, PatientCase, PlanContent } from "./types";

// 127.0.0.1, e não "localhost": alguns navegadores tentam o IPv6 (::1) primeiro e a API escuta só no IPv4
export const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8000";

const TOKEN_KEY = "conecta_token";

/** Token da sessão: só nesta aba, e some ao fechá-la. */
export const session = {
  get: () => (typeof window === "undefined" ? null : window.sessionStorage.getItem(TOKEN_KEY)),
  set: (token: string) => window.sessionStorage.setItem(TOKEN_KEY, token),
  clear: () => window.sessionStorage.removeItem(TOKEN_KEY),
};

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number
  ) {
    super(message);
  }
}

async function request<T>(path: string, init?: RequestInit & { json?: unknown }): Promise<T> {
  const { json, headers, ...rest } = init ?? {};
  const token = session.get();
  const allHeaders: Record<string, string> = {
    ...(json === undefined ? {} : { "Content-Type": "application/json" }),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(headers as Record<string, string> | undefined),
  };
  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      cache: "no-store",
      ...rest,
      headers: allHeaders,
      body: json === undefined ? rest.body : JSON.stringify(json),
    });
  } catch {
    throw new ApiError("Sem conexão com o servidor.", 0);
  }
  if (!res.ok) {
    const body = await res.json().catch(() => null);
    // erros de domínio vêm como texto; erros de validação do FastAPI vêm como lista
    const detail = typeof body?.detail === "string" ? body.detail : "Dados inválidos ou fora do intervalo aceito.";
    throw new ApiError(detail, res.status);
  }
  return (await res.json()) as T;
}

const patientPath = (id: string, suffix = "") => `/api/patients/${encodeURIComponent(id)}${suffix}`;

export const api = {
  login: (password: string) =>
    request<{ token: string; expiraEm: number }>("/auth/login", { method: "POST", json: { password } }),
  health: () => request<HealthStatus>("/health", { signal: AbortSignal.timeout(3000) }),
  patients: () => request<PatientCase[]>("/api/patients"),
  audit: () => request<AuditEvent[]>("/api/audit"),
  auditIntegrity: () => request<{ integra: boolean; eventos: number }>("/api/audit/verify"),

  consent: (id: string, accept: boolean | null) =>
    request<PatientCase>(patientPath(id, "/consent"), { method: "POST", json: { accept } }),
  sendMessage: (id: string, text: string) =>
    request<PatientCase>(patientPath(id, "/messages"), { method: "POST", json: { text } }),
  uploadExam: (id: string, file: File) => {
    const form = new FormData();
    form.append("file", file);
    return request<PatientCase>(patientPath(id, "/exams"), { method: "POST", body: form });
  },
  confirmExam: (id: string, creatinina: number, dataExame?: string) =>
    request<PatientCase>(patientPath(id, "/exams/confirm"), {
      method: "POST",
      json: { creatinina, data_exame: dataExame || null },
    }),
  updateClinicalData: (id: string, changes: Partial<Record<keyof ClinicalData, unknown>>) =>
    request<PatientCase>(patientPath(id, "/clinical-data"), { method: "PATCH", json: changes }),
  decide: (id: string, action: Exclude<DecisionAction, "pending">, conductText?: string) =>
    request<PatientCase>(patientPath(id, "/decision"), {
      method: "POST",
      json: { action, conduct_text: conductText ?? null },
    }),
  previewPlan: (id: string) => request<PlanContent>(patientPath(id, "/plan/preview"), { method: "POST" }),
  finalize: (id: string, plano: PlanContent) =>
    request<PatientCase>(patientPath(id, "/finalize"), { method: "POST", json: { plano } }),
  checkIn: (id: string, status: "stable" | "worsened", note: string) =>
    request<PatientCase>(patientPath(id, "/check-in"), { method: "POST", json: { status, note } }),
  resetDemo: (blank: boolean) => request<PatientCase[]>(`/api/demo/reset?blank=${blank}`, { method: "POST" }),
};
