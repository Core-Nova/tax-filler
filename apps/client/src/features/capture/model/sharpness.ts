/**
 * How sharp a preview frame is: the variance of its Laplacian (the second derivative of the grey
 * levels). A blurred frame has few strong edges, so the variance is low; text and page edges in
 * focus give a high one. The limit is a starting value to tune on a real phone. Pure.
 */
import type { GrayFrame } from './types';

/** Below this the frame counts as blurred (tuned on 160 px wide frames; to be checked on a device). */
export const MIN_SHARPNESS = 60;

/** Variance of the 4-neighbour Laplacian over the frame (the one-pixel border is skipped). */
export function laplacianVariance(frame: GrayFrame): number {
  const { width, height, data } = frame;
  if (width < 3 || height < 3) return 0;
  let sum = 0;
  let sumSquares = 0;
  let n = 0;
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const i = y * width + x;
      const lap =
        4 * (data[i] as number) -
        (data[i - 1] as number) -
        (data[i + 1] as number) -
        (data[i - width] as number) -
        (data[i + width] as number);
      sum += lap;
      sumSquares += lap * lap;
      n += 1;
    }
  }
  const mean = sum / n;
  return sumSquares / n - mean * mean;
}

export function isSharp(frame: GrayFrame, limit: number = MIN_SHARPNESS): boolean {
  return laplacianVariance(frame) >= limit;
}
