/**
 * What of the upload queue is kept between runs: metadata only (name, type, size, case, state,
 * attempt). Never the file bytes and never anything read from the file. Pure: no I/O.
 */
import type { DropItem } from './dropQueue';

export const QUEUE_KEY = 'documents.uploadQueue.v1';
/** A phone keystore holds small values; the newest rows win. */
export const MAX_PERSISTED = 20;

const STATES = new Set(['waiting', 'uploading', 'done', 'failed']);

/** Unfinished and failed rows as JSON; finished rows need no keeping. */
export function serializeQueue(items: DropItem[]): string {
  const kept = items
    .filter((i) => i.state !== 'done')
    .slice(-MAX_PERSISTED)
    .map((i) => ({
      id: i.id,
      name: i.name,
      type: i.type,
      size: i.size,
      caseId: i.caseId,
      state: i.state,
      code: i.code,
      attempt: i.attempt,
      slot: i.slot,
      replaceId: i.replaceId,
    }));
  return JSON.stringify(kept);
}

function asItem(raw: unknown): DropItem | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.id !== 'number' || typeof r.name !== 'string') return null;
  if (typeof r.state !== 'string' || !STATES.has(r.state)) return null;
  return {
    id: r.id,
    name: r.name,
    state: r.state as DropItem['state'],
    percent: 0,
    ...(typeof r.type === 'string' ? { type: r.type } : {}),
    ...(typeof r.size === 'number' ? { size: r.size } : {}),
    ...(typeof r.caseId === 'string' ? { caseId: r.caseId } : {}),
    ...(typeof r.code === 'string' ? { code: r.code } : {}),
    ...(typeof r.attempt === 'number' ? { attempt: r.attempt } : {}),
    ...(typeof r.slot === 'string' ? { slot: r.slot } : {}),
    ...(typeof r.replaceId === 'string' ? { replaceId: r.replaceId } : {}),
  };
}

/** Reads what `serializeQueue` wrote; anything unreadable gives an empty queue. */
export function parseQueue(text: string | null): DropItem[] {
  if (!text) return [];
  try {
    const raw: unknown = JSON.parse(text);
    if (!Array.isArray(raw)) return [];
    return raw.map(asItem).filter((i): i is DropItem => i !== null);
  } catch {
    return [];
  }
}
