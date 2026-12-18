import type { PickedFile } from '../types';

/** The long side of a decoded picture; 0 when the browser cannot decode it. */
async function decode(blob: Blob): Promise<ImageBitmap | null> {
  if (typeof createImageBitmap !== 'function') return null;
  try {
    return await createImageBitmap(blob);
  } catch {
    return null;
  }
}

function toJpeg(canvas: HTMLCanvasElement, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
}

function jpegName(name: string): string {
  return name.replace(/\.[A-Za-z0-9]+$/, '') + '.jpg';
}

/**
 * Canvas-based downscale for the browser: decodes the picture, draws it at the capped size on a
 * white background (a PNG with transparency would turn black as JPEG) and encodes JPEG.
 * Null when it is small enough already or anything fails: the caller then uploads the original.
 */
export async function downscaleInBrowser(
  file: PickedFile,
  maxEdge: number,
  quality: number,
): Promise<PickedFile | null> {
  if (typeof document === 'undefined') return null;
  const bitmap = await decode(file.blob);
  if (!bitmap) return null;
  const long = Math.max(bitmap.width, bitmap.height);
  if (long <= maxEdge) {
    bitmap.close();
    return null;
  }
  const scale = maxEdge / long;
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const context = canvas.getContext('2d');
  if (!context) {
    bitmap.close();
    return null;
  }
  context.fillStyle = 'white';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await toJpeg(canvas, quality);
  if (!blob) return null;
  return { name: jpegName(file.name), type: 'image/jpeg', size: blob.size, blob };
}
