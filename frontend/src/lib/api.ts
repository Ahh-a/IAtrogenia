/**
 * Camada de integração com o Back-end FastAPI (+ webhook WAHA/WhatsApp).
 * Por padrão (modo offline / sem backend rodando), o front opera 100% local com dados sintéticos.
 * Quando NEXT_PUBLIC_API_URL estiver ativo e respondendo, as chamadas sincronizam com o FastAPI.
 */

import { AuditEvent, ClinicalData, DecisionAction, PatientCase } from "./types";

const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

export async function checkBackendHealth(): Promise<boolean> {
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 1500);
    const res = await fetch(`${API_BASE}/health`, { signal: controller.signal });
    clearTimeout(timeout);
    return res.ok;
  } catch {
    return false;
  }
}

export async function fetchPatientsFromApi(): Promise<PatientCase[] | null> {
  try {
    const res = await fetch(`${API_BASE}/api/patients`, { cache: "no-store" });
    if (!res.ok) return null;
    return (await res.json()) as PatientCase[];
  } catch {
    return null;
  }
}

export async function fetchAuditLogFromApi(): Promise<AuditEvent[] | null> {
  try {
    const res = await fetch(`${API_BASE}/api/audit`, { cache: "no-store" });
    if (!res.ok) return null;
    return (await res.json()) as AuditEvent[];
  } catch {
    return null;
  }
}

export async function sendPatientMessageApi(patientId: string, text: string) {
  const res = await fetch(`${API_BASE}/api/patients/${patientId}/messages`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text }),
  });
  return res.ok ? res.json() : null;
}

export async function updateClinicalDataApi(patientId: string, clinicalData: ClinicalData) {
  const res = await fetch(`${API_BASE}/api/patients/${patientId}/clinical-data`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(clinicalData),
  });
  return res.ok ? res.json() : null;
}

export async function submitProfessionalDecisionApi(
  patientId: string,
  action: DecisionAction,
  conductText?: string
) {
  const res = await fetch(`${API_BASE}/api/patients/${patientId}/decision`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action, conduct_text: conductText }),
  });
  return res.ok ? res.json() : null;
}
