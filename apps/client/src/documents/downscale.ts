/**
 * Pictures are made smaller before they are uploaded (MB09): a 12 MP phone photo is 4 to 8 MB and
 * the 20 MB limit is shared with the rest of a batch. The cap keeps the OCR whole: document-service
 * works from about 220 DPI upward on an A4 page (it scales up to ~300 DPI itself), and 2400 px on
 * the long side of an A4 page is 205 DPI, a little above what it needs; the capture flow already
 * caps scans at 2000 px. PDFs are never touched. Pure: the platform does the decoding.
 */
import type { PickedFile, Files } from '../platform/types';

export const UPLOAD_MAX_EDGE = 2400;
export const UPLOAD_JPEG_QUALITY = 0.85;
/** Below this the file is sent as it is: decoding costs more than the saving. */
export const DOWNSCALE_MIN_BYTES = 600 * 1024;

const PICTURE_TYPES = new Set(['image/jpeg', 'image/png']);

export function isShrinkable(file: PickedFile): boolean {
  return PICTURE_TYPES.has(file.type.toLowerCase()) && file.size >= DOWNSCALE_MIN_BYTES;
}

/** The smaller copy when there is one that is really smaller; otherwise the original. Never throws. */
export async function shrinkForUpload(file: PickedFile, files: Files): Promise<PickedFile> {
  if (!files.downscaleImage || !isShrinkable(file)) return file;
  try {
    const small = await files.downscaleImage(file, UPLOAD_MAX_EDGE, UPLOAD_JPEG_QUALITY);
    return small && small.size > 0 && small.size < file.size ? small : file;
  } catch {
    return file;
  }
}

export function shrinkAllForUpload(list: PickedFile[], files: Files): Promise<PickedFile[]> {
  return Promise.all(list.map((f) => shrinkForUpload(f, files)));
}
