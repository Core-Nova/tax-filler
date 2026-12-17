import type { GrayFrame, Point, RgbaImage } from '../src/features/capture/model/types';

/** True when (x, y) is inside the polygon (even-odd rule). */
export function inside(poly: readonly Point[], x: number, y: number): boolean {
  let hit = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i] as Point;
    const b = poly[j] as Point;
    if (a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) hit = !hit;
  }
  return hit;
}

/** A grey frame with `shape` (pixel coordinates) in `fg` on a `bg` background. */
export function shapeFrame(
  width: number,
  height: number,
  shape: readonly Point[],
  fg = 220,
  bg = 40,
): GrayFrame {
  const data = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) data[y * width + x] = inside(shape, x + 0.5, y + 0.5) ? fg : bg;
  }
  return { width, height, data };
}

export const rect = (x0: number, y0: number, x1: number, y1: number): Point[] => [
  { x: x0, y: y0 },
  { x: x1, y: y0 },
  { x: x1, y: y1 },
  { x: x0, y: y1 },
];

/** A frame of stripes: sharp (high variance) or flat. */
export function stripes(width: number, height: number, period: number): GrayFrame {
  const data = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++)
      data[y * width + x] = Math.floor(x / period) % 2 === 0 ? 20 : 235;
  }
  return { width, height, data };
}

/** Colour pixels from a function of (x, y). */
export function rgba(
  width: number,
  height: number,
  color: (x: number, y: number) => [number, number, number],
): RgbaImage {
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const [r, g, b] = color(x, y);
      data.set([r, g, b, 255], (y * width + x) * 4);
    }
  }
  return { width, height, data };
}
