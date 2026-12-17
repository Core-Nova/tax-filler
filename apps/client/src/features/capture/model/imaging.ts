/**
 * Picture work in JavaScript (jpeg-js): read a camera shot as grey preview or colour pixels and
 * write a JPEG. No native module is involved, so this runs in Expo Go. Hermes has no `Buffer`, which
 * jpeg-js's encoder returns, so the `buffer` package is installed on first use.
 */
import { Buffer } from 'buffer';
import { decode, encode } from 'jpeg-js';
import type { GrayFrame, RgbaImage } from './types';

function ensureBuffer(): void {
  const scope = globalThis as { Buffer?: unknown };
  if (scope.Buffer === undefined) scope.Buffer = Buffer;
}

/** Reads a JPEG into colour pixels. */
export function decodeJpeg(bytes: Uint8Array): RgbaImage {
  const image = decode(bytes, { useTArray: true, formatAsRGBA: true, maxMemoryUsageInMB: 768 });
  return { width: image.width, height: image.height, data: image.data };
}

/** Writes colour pixels as a JPEG at `quality` (0 to 1). */
export function encodeJpeg(image: RgbaImage, quality: number): Uint8Array {
  ensureBuffer();
  const out = encode(image, Math.round(Math.min(Math.max(quality, 0.05), 1) * 100));
  return new Uint8Array(out.data);
}

/** Grey level of one pixel (integer Rec. 601 weights). */
export function grayOf(r: number, g: number, b: number): number {
  return (r * 77 + g * 150 + b * 29) >> 8;
}

/** The mean grey of the `block` by `block` pixels whose top-left corner is (x0, y0). */
function blockMean(image: RgbaImage, x0: number, y0: number, block: number): number {
  let sum = 0;
  for (let dy = 0; dy < block; dy++) {
    for (let dx = 0; dx < block; dx++) {
      const i = ((y0 + dy) * image.width + (x0 + dx)) * 4;
      const d = image.data;
      sum += grayOf(d[i] as number, d[i + 1] as number, d[i + 2] as number);
    }
  }
  return Math.round(sum / (block * block));
}

/** Shrinks colour pixels to a grey frame about `width` pixels wide by averaging blocks. */
export function toGrayFrame(image: RgbaImage, width: number): GrayFrame {
  const block = Math.max(1, Math.floor(image.width / width));
  const w = Math.floor(image.width / block);
  const h = Math.floor(image.height / block);
  const data = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) data[y * w + x] = blockMean(image, x * block, y * block, block);
  }
  return { width: w, height: h, data };
}

/** The bytes of a base64 text (a camera shot asked for as base64). */
export function bytesFromBase64(text: string): Uint8Array {
  ensureBuffer();
  return new Uint8Array(Buffer.from(text, 'base64'));
}
