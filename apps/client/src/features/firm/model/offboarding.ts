import type { ClientExport, ClientOffboarding } from '@taxfiller/api-types';
import { ApiError } from '../../../api/client';

/**
 * The offboarding screen's rules (AF28): what to show for the checklist and the export. The BFF joins the services and
 * the services decide; nothing here grants anything.
 */

export type OffboardingStepKey = ClientOffboarding['steps'][number]['key'];

/** What the screen says for a refused load: flag off (404), not a partner (403), anything else. */
export function loadProblem(e: unknown): 'notOn' | 'partnerOnly' | 'failed' {
  if (e instanceof ApiError && e.status === 404) return 'notOn';
  if (e instanceof ApiError && e.status === 403) return 'partnerOnly';
  return 'failed';
}

/** An export still being made: the screen offers Refresh, not a new one. */
export function exportBusy(exported: ClientExport | null | undefined): boolean {
  return exported?.status === 'collecting' || exported?.status === 'building';
}

/** The copy key and values of an export's status line. */
export function exportLine(exported: ClientExport): {
  key: string;
  values?: Record<string, string>;
} {
  if (exported.status === 'ready') {
    return { key: 'firm.off.export.ready', values: { date: dayOf(exported.expiresAt ?? '') } };
  }
  return { key: `firm.off.export.${exported.status}` };
}

/** Why starting an export failed, as a copy key. */
export function exportProblem(e: unknown): string {
  const code = e instanceof ApiError ? e.code : undefined;
  if (code === 'export_too_large') return 'firm.off.export.tooLarge';
  if (code === 'export_incomplete') return 'firm.off.export.incomplete';
  return loadProblem(e) === 'partnerOnly' ? 'firm.off.partnerOnly' : 'firm.off.failed';
}

/** The copy key and values of the client's status line. */
export function statusLine(view: ClientOffboarding): {
  key: string;
  values?: Record<string, string>;
} {
  if (view.status === 'leaving') {
    return { key: 'firm.off.status.leaving', values: { date: dayOf(view.handoverDate ?? '') } };
  }
  return { key: `firm.off.status.${view.status}` };
}

/** Whether the screen offers the handover (`leaving` → `former`): the client is leaving. */
export function mayHandOver(view: ClientOffboarding): boolean {
  return view.status === 'leaving';
}

/** `2026-12-31` from a date or a moment; the value itself when it is neither. */
export function dayOf(value: string): string {
  return /^\d{4}-\d{2}-\d{2}/.test(value) ? value.slice(0, 10) : value;
}

/** Only https download links are opened (and the local object store in development). */
export function safeLink(url: string): boolean {
  return url.startsWith('https://') || url.startsWith('http://localhost');
}
