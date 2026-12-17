/**
 * The pages of one scan, in the order they will be sent. Every function returns a new list.
 * Pure: the screen holds the list in state and the camera never touches it.
 */
import type { Quad } from './types';

/** More pages than this are refused (a scan of a whole file is several uploads, not one). */
export const MAX_PAGES = 30;

export interface ScanPage {
  id: string;
  /** The picture as the camera made it (a local file address). */
  uri: string;
  width: number;
  height: number;
  /** Where the page edges were found, or the whole picture when none were. */
  quad: Quad;
}

export function canAddPage(pages: readonly ScanPage[]): boolean {
  return pages.length < MAX_PAGES;
}

/** Appends a page; a full list is returned unchanged. */
export function addPage(pages: readonly ScanPage[], page: ScanPage): ScanPage[] {
  return canAddPage(pages) ? [...pages, page] : [...pages];
}

export function removePage(pages: readonly ScanPage[], id: string): ScanPage[] {
  return pages.filter((p) => p.id !== id);
}

/** Puts a new shot in the place of the page with `id` (retake); an unknown id changes nothing. */
export function replacePage(
  pages: readonly ScanPage[],
  id: string,
  shot: Omit<ScanPage, 'id'>,
): ScanPage[] {
  return pages.map((p) => (p.id === id ? { ...shot, id } : p));
}

/** Moves the page at `from` to `to`; positions outside the list change nothing. */
export function movePage(pages: readonly ScanPage[], from: number, to: number): ScanPage[] {
  const next = [...pages];
  if (from === to || from < 0 || to < 0 || from >= next.length || to >= next.length) return next;
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved as ScanPage);
  return next;
}

/** Moves the page with `id` one place (-1 earlier, +1 later); the ends stay where they are. */
export function shiftPage(pages: readonly ScanPage[], id: string, step: -1 | 1): ScanPage[] {
  const at = pages.findIndex((p) => p.id === id);
  return at < 0 ? [...pages] : movePage(pages, at, at + step);
}

/** A page id that is not in use: "p1", "p2", ... */
export function nextPageId(pages: readonly ScanPage[]): string {
  const used = new Set(pages.map((p) => p.id));
  let n = pages.length + 1;
  while (used.has(`p${n}`)) n += 1;
  return `p${n}`;
}

/** The file name of a scan: one page is a picture, several are one PDF. */
export function scanFileName(pageCount: number, stamp: string): { name: string; type: string } {
  return pageCount === 1
    ? { name: `scan-${stamp}.jpg`, type: 'image/jpeg' }
    : { name: `scan-${stamp}.pdf`, type: 'application/pdf' };
}
