import type { BffFirmApi } from '@taxfiller/api-types';
import { ApiError } from '../../../api/client';
import { dayOf } from './offboarding';

/**
 * The firm-wide export of every client's files (AF27, flags `firm.files` and `firm.firm_export`): what the card shows
 * and says. document-service decides everything (partners only, the flag, which clients are left out); nothing here
 * grants anything.
 */
export type FirmExport = BffFirmApi.components['schemas']['FirmExport'];

/** How often a queued or running export is read again, in milliseconds. */
export const POLL_MS = 3000;

/** Still being made: the card shows the progress and offers no new export. */
export function exportRunning(exported: FirmExport | null | undefined): boolean {
  return exported?.status === 'queued' || exported?.status === 'running';
}

/** The export the card is about: the one being made (there is at most one), else the newest. */
export function shownExport(items: readonly FirmExport[] | undefined): FirmExport | null {
  if (!items || items.length === 0) return null;
  return items.find(exportRunning) ?? items[0] ?? null;
}

/** The polling interval of the list read: `false` (stop) once nothing is queued or running. */
export function pollInterval(items: readonly FirmExport[] | undefined): number | false {
  return items?.some(exportRunning) ? POLL_MS : false;
}

/** Clients built so far, out of all, and the share for the progress bar. */
export function progressOf(exported: FirmExport): { done: number; total: number; percent: number } {
  const total = Math.max(0, exported.clientsTotal);
  const done = Math.min(Math.max(0, exported.clientsDone), total);
  return { done, total, percent: total === 0 ? 0 : Math.round((done / total) * 100) };
}

/** The copy key and values of the status line. */
export function statusLine(exported: FirmExport): { key: string; values?: Record<string, string> } {
  if (exported.status === 'ready') {
    return { key: 'firm.fexp.status.ready', values: { date: dayOf(exported.expiresAt ?? '') } };
  }
  if (exported.status === 'failed') {
    const reason = exported.failure ?? 'build_failed';
    return { key: `firm.fexp.failed.${reason}` };
  }
  return { key: `firm.fexp.status.${exported.status}` };
}

/** What the card shows when the read is refused: off (404) or no permission (403) hides it; anything else is a failure. */
export function loadOutcome(e: unknown): 'hidden' | 'failed' {
  return e instanceof ApiError && (e.status === 404 || e.status === 403) ? 'hidden' : 'failed';
}

/** Why starting or downloading failed, as a copy key; `running` (409 `export_running`) is not a failure: the card shows that export. */
export function actionProblem(e: unknown): string {
  if (e instanceof ApiError && e.status === 409 && e.code === 'export_running') return 'running';
  if (e instanceof ApiError && e.status === 409) return 'firm.fexp.notReady';
  if (e instanceof ApiError && e.status === 403) return 'firm.fexp.partnerOnly';
  if (e instanceof ApiError && e.status === 404) return 'firm.fexp.gone';
  return 'firm.fexp.problem';
}
