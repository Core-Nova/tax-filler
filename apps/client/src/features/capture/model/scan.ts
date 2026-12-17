/**
 * Turns the pages of a scan into one file for the upload queue: each page is cut out along its quad,
 * straightened, written as a JPEG that fits its share of the size limit, and then the pages become
 * one JPEG (one page) or one PDF (several). The picture and file work comes in through `ScanIo`, so
 * this is tested without a phone.
 */
import { MAX_UPLOAD_BYTES } from '../../../documents/logic';
import { FIRST_SETTING, type Setting, nextAttempt, pageBudget, withinLimit } from './budget';
import { decodeJpeg, encodeJpeg } from './imaging';
import { type ScanPage, scanFileName } from './pages';
import { type PdfPage, buildPdf } from './pdf';
import { warpPerspective } from './warp';

export interface ScanIo {
  /** A JPEG copy of the picture, long side at most `maxEdge`; returns the new address. */
  resize(uri: string, maxEdge: number, quality: number): Promise<{ uri: string }>;
  readBytes(uri: string): Promise<Uint8Array>;
}

export type ScanFailure = 'scan_too_large' | 'scan_empty';

export class ScanError extends Error {
  constructor(readonly code: ScanFailure) {
    super(code);
  }
}

export interface BuiltScan {
  name: string;
  type: string;
  bytes: Uint8Array;
}

/** One page, made small enough: tries the settings `nextAttempt` offers until the page fits `budget`. */
export async function renderPage(page: ScanPage, io: ScanIo, budget: number): Promise<PdfPage> {
  let setting: Setting = FIRST_SETTING;
  for (;;) {
    const small = await io.resize(page.uri, setting.maxEdge, 0.95);
    const picture = decodeJpeg(await io.readBytes(small.uri));
    const straight = warpPerspective(picture, page.quad, setting.maxEdge);
    const jpeg = encodeJpeg(straight, setting.quality);
    const attempt = nextAttempt(jpeg.length, budget, setting);
    if (attempt.kind === 'fits') return { jpeg, width: straight.width, height: straight.height };
    if (attempt.kind === 'give_up') throw new ScanError('scan_too_large');
    setting = attempt.setting;
  }
}

/** All pages, in order, as one file; `stamp` goes into the file name. Pages are made one at a time to keep memory low. */
export async function buildScan(
  pages: readonly ScanPage[],
  io: ScanIo,
  stamp: string,
  limit: number = MAX_UPLOAD_BYTES,
): Promise<BuiltScan> {
  if (pages.length === 0) throw new ScanError('scan_empty');
  const budget = pageBudget(pages.length, limit);
  const made: PdfPage[] = [];
  for (const page of pages) made.push(await renderPage(page, io, budget));
  const { name, type } = scanFileName(pages.length, stamp);
  const bytes = pages.length === 1 ? (made[0] as PdfPage).jpeg : buildPdf(made);
  if (!withinLimit(bytes.length, limit)) {
    throw new ScanError('scan_too_large');
  }
  return { name, type, bytes };
}
