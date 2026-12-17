/**
 * Keeps a scan inside the upload limit (20 MB per file, contracts/openapi/bff.yaml) and each page
 * near the 3 MB the capture rules ask for. A page is first made at a quality and size; if it is too
 * big, `nextAttempt` says what to try next, lower quality first and then a smaller picture, until
 * it fits or there is nothing left to give up. Pure: the caller does the encoding.
 */
import { MAX_UPLOAD_BYTES } from '../../../documents/logic';

/** The capture rules' size for one page. */
export const PAGE_BYTES = 3 * 1024 * 1024;
/** What the PDF wrapper costs per page and in total (objects, lengths, trailer). */
export const PDF_PAGE_OVERHEAD = 400;
export const PDF_FIXED_OVERHEAD = 1024;
/** Stay a little under the limit: the size is checked on the final bytes, this only plans. */
export const SAFETY = 0.95;

export interface Setting {
  /** JPEG quality, 0 to 1. */
  quality: number;
  /** Longest side in pixels. */
  maxEdge: number;
}

export const FIRST_SETTING: Setting = { quality: 0.85, maxEdge: 2000 };
export const MIN_QUALITY = 0.5;
export const MIN_EDGE = 1000;
const QUALITY_STEP = 0.1;
const EDGE_FACTOR = 0.8;

/** Bytes one page may take so that `pages` pages together stay under the limit. */
export function pageBudget(pages: number, limit: number = MAX_UPLOAD_BYTES): number {
  if (pages <= 1) return Math.min(PAGE_BYTES, Math.floor(limit * SAFETY));
  const room = Math.floor(limit * SAFETY) - PDF_FIXED_OVERHEAD - pages * PDF_PAGE_OVERHEAD;
  return Math.min(PAGE_BYTES, Math.max(0, Math.floor(room / pages)));
}

export type Attempt = { kind: 'fits' } | { kind: 'retry'; setting: Setting } | { kind: 'give_up' };

/** Whether `bytes` is enough for the page, and if not, the next quality and size to try. */
export function nextAttempt(bytes: number, budget: number, current: Setting): Attempt {
  if (bytes <= budget) return { kind: 'fits' };
  if (current.quality - QUALITY_STEP >= MIN_QUALITY - 1e-9) {
    return {
      kind: 'retry',
      setting: { ...current, quality: Math.round((current.quality - QUALITY_STEP) * 100) / 100 },
    };
  }
  const edge = Math.floor(current.maxEdge * EDGE_FACTOR);
  if (edge >= MIN_EDGE) {
    return { kind: 'retry', setting: { quality: FIRST_SETTING.quality - 0.15, maxEdge: edge } };
  }
  return { kind: 'give_up' };
}

/** True when the whole file may be uploaded. */
export function withinLimit(bytes: number, limit: number = MAX_UPLOAD_BYTES): boolean {
  return bytes > 0 && bytes <= limit;
}
