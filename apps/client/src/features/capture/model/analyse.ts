/**
 * One preview frame in, one verdict out: where the page is (if anywhere) and whether the frame is
 * sharp. The preview arrives as a small JPEG; it is read, shrunk to a grey frame and judged.
 */
import { decodeJpeg, toGrayFrame } from './imaging';
import { type QuadOptions, DEFAULT_QUAD_OPTIONS, detectQuad } from './quad';
import { MIN_SHARPNESS, laplacianVariance } from './sharpness';
import type { GrayFrame, Quad } from './types';

/** Preview frames are judged at this width in pixels. */
export const ANALYSIS_WIDTH = 160;

export interface FrameVerdict {
  quad: Quad | null;
  sharp: boolean;
  sharpness: number;
}

/** Judges a grey frame. */
export function judgeFrame(
  frame: GrayFrame,
  quadOptions: QuadOptions = DEFAULT_QUAD_OPTIONS,
  minSharpness: number = MIN_SHARPNESS,
): FrameVerdict {
  const sharpness = laplacianVariance(frame);
  return {
    quad: detectQuad(frame, quadOptions)?.quad ?? null,
    sharp: sharpness >= minSharpness,
    sharpness,
  };
}

/** Judges a preview JPEG; an unreadable one counts as "nothing found, not sharp". */
export function analyseJpeg(bytes: Uint8Array): FrameVerdict {
  try {
    return judgeFrame(toGrayFrame(decodeJpeg(bytes), ANALYSIS_WIDTH));
  } catch {
    return { quad: null, sharp: false, sharpness: 0 };
  }
}
