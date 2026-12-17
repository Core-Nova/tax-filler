import { api } from '../../../api/http';
import type {
  BreakGlassAnswers,
  BreakGlassOpen,
  BreakGlassRequest,
  BreakGlassSession,
  CaseDocumentEntry,
  CaseSummary,
} from '../model/breakGlass';

const BASE = '/api/admin/break-glass';
const enc = encodeURIComponent;

export function requestAccess(body: BreakGlassRequest): Promise<BreakGlassSession> {
  return api<BreakGlassSession>(BASE, { method: 'POST', body });
}

export async function myRequests(): Promise<BreakGlassSession[]> {
  return (await api<{ items: BreakGlassSession[] }>(`${BASE}/mine`)).items;
}

export async function pendingRequests(): Promise<BreakGlassSession[]> {
  return (await api<{ items: BreakGlassSession[] }>(`${BASE}/pending`)).items;
}

export function decideRequest(
  id: string,
  decision: 'approve' | 'reject',
): Promise<BreakGlassSession> {
  return api<BreakGlassSession>(`${BASE}/${enc(id)}/${decision}`, { method: 'POST' });
}

export function openAccess(id: string): Promise<BreakGlassOpen> {
  return api<BreakGlassOpen>(`${BASE}/${enc(id)}/open`, { method: 'POST' });
}

export function activeAccess(): Promise<BreakGlassOpen> {
  return api<BreakGlassOpen>(`${BASE}/active`);
}

export function endAccess(id: string): Promise<void> {
  return api<void>(`${BASE}/${enc(id)}/end`, { method: 'POST' });
}

export function userCases(id: string): Promise<CaseSummary[]> {
  return api<CaseSummary[]>(`${BASE}/${enc(id)}/cases`);
}

export function caseAnswers(id: string, caseId: string): Promise<BreakGlassAnswers> {
  return api<BreakGlassAnswers>(`${BASE}/${enc(id)}/cases/${enc(caseId)}/answers`);
}

export async function caseDocuments(id: string, caseId: string): Promise<CaseDocumentEntry[]> {
  const body = await api<{ documents?: CaseDocumentEntry[] }>(
    `${BASE}/${enc(id)}/cases/${enc(caseId)}/documents`,
  );
  return body.documents ?? [];
}
