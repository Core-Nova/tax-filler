/**
 * Page-edge detection on a small grey preview frame, in plain TypeScript (no native module, so it
 * runs in Expo Go and a development build alike). The method is deliberately simple: split the
 * picture into light and dark with Otsu's threshold, take the biggest connected area, read its four
 * extreme corners and accept it only when it is large enough, convex and fills its own quad. A page
 * on a table of a clearly different brightness passes; a white page on a white table does not (the
 * person then uses the shutter and the full picture). Pure: no React, no I/O.
 */
import type { GrayFrame, Point, Quad } from './types';

export interface QuadOptions {
  /** Smallest share of the frame the page may cover. */
  minArea: number;
  /** Largest share (a page that fills the whole frame is "no edge found"). */
  maxArea: number;
  /** How much of the quad the found area must fill (1 for a perfect rectangle). */
  minFill: number;
  /** Shortest side of the quad, as a share of the frame's shorter side. */
  minSide: number;
}

export const DEFAULT_QUAD_OPTIONS: QuadOptions = {
  minArea: 0.2,
  maxArea: 0.97,
  minFill: 0.82,
  minSide: 0.25,
};

export interface Detection {
  quad: Quad;
  /** Share of the frame inside the quad. */
  area: number;
  /** How well the found area fills the quad, 0 to 1. */
  fill: number;
}

/** Otsu's threshold: the grey level that best separates dark from light. */
export function otsuThreshold(data: Uint8Array): number {
  const hist = new Array<number>(256).fill(0);
  let sum = 0;
  for (const v of data) {
    hist[v] = (hist[v] ?? 0) + 1;
    sum += v;
  }
  const total = data.length;
  let weightB = 0;
  let sumB = 0;
  let best = -1;
  let threshold = 0;
  for (let t = 0; t < 256; t++) {
    const count = hist[t] ?? 0;
    weightB += count;
    const weightF = total - weightB;
    if (weightF === 0) break;
    sumB += t * count;
    if (weightB === 0) continue;
    const between = weightB * weightF * (sumB / weightB - (sum - sumB) / weightF) ** 2;
    if (between > best) {
      best = between;
      threshold = t;
    }
  }
  return threshold;
}

interface Region {
  count: number;
  /** Pixel coordinates of the extremes of x+y (top-left, bottom-right) and x-y (bottom-left, top-right). */
  tl: Point;
  br: Point;
  tr: Point;
  bl: Point;
}

const NEIGHBOURS: readonly (readonly [number, number])[] = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

function newRegion(): Region {
  const origin = { x: 0, y: 0 };
  return { count: 0, tl: origin, br: origin, tr: origin, bl: origin };
}

/** Widens `region` with one pixel; the four extremes are kept as the first pixel seen until beaten. */
function includePixel(region: Region, x: number, y: number, first: boolean): void {
  const sum = x + y;
  const diff = x - y;
  if (first) {
    const p = { x, y };
    region.tl = region.br = region.tr = region.bl = p;
  } else {
    if (sum < region.tl.x + region.tl.y) region.tl = { x, y };
    if (sum > region.br.x + region.br.y) region.br = { x, y };
    if (diff > region.tr.x - region.tr.y) region.tr = { x, y };
    if (diff < region.bl.x - region.bl.y) region.bl = { x, y };
  }
  region.count += 1;
}

/** The arrays the region search works on: the mask, which pixels were visited and the stack of pixels still to look at. */
interface Grid {
  mask: Uint8Array;
  seen: Uint8Array;
  stack: Int32Array;
  width: number;
}

/** Grows the region that contains `start`, marking its pixels in `grid.seen`. */
function growRegion(grid: Grid, start: number): Region {
  const region = newRegion();
  let top = 0;
  grid.stack[top++] = start;
  grid.seen[start] = 1;
  while (top > 0) {
    const at = grid.stack[--top] as number;
    const x = at % grid.width;
    const y = (at - x) / grid.width;
    includePixel(region, x, y, region.count === 0);
    top = pushNeighbours(grid, top, x, y);
  }
  return region;
}

/** Puts the unseen set neighbours of (x, y) on the stack; returns the new stack height. */
function pushNeighbours(grid: Grid, height: number, x: number, y: number): number {
  const { mask, seen, stack, width } = grid;
  const rows = mask.length / width;
  let top = height;
  for (const [dx, dy] of NEIGHBOURS) {
    const nx = x + dx;
    const ny = y + dy;
    if (nx < 0 || ny < 0 || nx >= width || ny >= rows) continue;
    const next = ny * width + nx;
    if (mask[next] !== 1 || seen[next] === 1) continue;
    seen[next] = 1;
    stack[top++] = next;
  }
  return top;
}

/** The largest 4-connected group of set pixels in `mask`. */
function largestRegion(mask: Uint8Array, width: number): Region {
  const grid: Grid = {
    mask,
    seen: new Uint8Array(mask.length),
    stack: new Int32Array(mask.length),
    width,
  };
  let best = newRegion();
  for (let start = 0; start < mask.length; start++) {
    if (mask[start] !== 1 || grid.seen[start] === 1) continue;
    const region = growRegion(grid, start);
    if (region.count > best.count) best = region;
  }
  return best;
}

/** Area of a polygon (shoelace), always positive. */
export function polygonArea(points: readonly Point[]): number {
  let twice = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i] as Point;
    const b = points[(i + 1) % points.length] as Point;
    twice += a.x * b.y - b.x * a.y;
  }
  return Math.abs(twice) / 2;
}

/** True when every turn of the polygon goes the same way (no dent, no crossing). */
export function isConvex(points: readonly Point[]): boolean {
  let sign = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i] as Point;
    const b = points[(i + 1) % points.length] as Point;
    const c = points[(i + 2) % points.length] as Point;
    const cross = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
    if (cross === 0) continue;
    const turn = Math.sign(cross);
    if (sign !== 0 && turn !== sign) return false;
    sign = turn;
  }
  return sign !== 0;
}

export function distance(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/** A pixel position as a share of the frame, taken at the pixel's centre. */
function normalise(p: Point, frame: GrayFrame): Point {
  return { x: (p.x + 0.5) / frame.width, y: (p.y + 0.5) / frame.height };
}

function judge(region: Region, frame: GrayFrame, options: QuadOptions): Detection | null {
  const corners = [region.tl, region.tr, region.br, region.bl];
  const quadArea = polygonArea(corners);
  // corners are pixel centres, so the largest possible quad spans (width - 1) by (height - 1)
  const frameArea = (frame.width - 1) * (frame.height - 1);
  const fill = quadArea > 0 ? Math.min(1, region.count / quadArea) : 0;
  const area = quadArea / frameArea;
  const shortest = Math.min(...corners.map((c, i) => distance(c, corners[(i + 1) % 4] as Point)));
  const ok =
    area >= options.minArea &&
    area <= options.maxArea &&
    fill >= options.minFill &&
    shortest >= options.minSide * Math.min(frame.width, frame.height) &&
    isConvex(corners);
  if (!ok) return null;
  const quad: Quad = [region.tl, region.tr, region.br, region.bl].map((p) =>
    normalise(p, frame),
  ) as unknown as Quad;
  return { quad, area, fill };
}

/** The mean of the (up to) 3 by 3 pixels around (x, y). */
function neighbourMean(frame: GrayFrame, x: number, y: number): number {
  const { width, height, data } = frame;
  let sum = 0;
  let n = 0;
  for (let ny = Math.max(0, y - 1); ny <= Math.min(height - 1, y + 1); ny++) {
    for (let nx = Math.max(0, x - 1); nx <= Math.min(width - 1, x + 1); nx++) {
      sum += data[ny * width + nx] as number;
      n += 1;
    }
  }
  return Math.round(sum / n);
}

/** A 3 by 3 box blur (edges use the pixels they have), to keep paper grain from breaking the area up. */
export function blur3(frame: GrayFrame): Uint8Array {
  const out = new Uint8Array(frame.data.length);
  for (let y = 0; y < frame.height; y++) {
    for (let x = 0; x < frame.width; x++) out[y * frame.width + x] = neighbourMean(frame, x, y);
  }
  return out;
}

/** Difference between the mean grey of the pixels above and at or below the threshold. */
export function contrast(data: Uint8Array, threshold: number): number {
  let light = 0;
  let dark = 0;
  let lightSum = 0;
  let darkSum = 0;
  for (const v of data) {
    if (v > threshold) {
      light += 1;
      lightSum += v;
    } else {
      dark += 1;
      darkSum += v;
    }
  }
  return light === 0 || dark === 0 ? 0 : lightSum / light - darkSum / dark;
}

/** The page in `frame`, or null when nothing page-like was found. Tries a light page and a dark page. */
export function detectQuad(
  frame: GrayFrame,
  options: QuadOptions = DEFAULT_QUAD_OPTIONS,
): Detection | null {
  const smooth = blur3(frame);
  const threshold = otsuThreshold(smooth);
  let best: Detection | null = null;
  for (const light of [true, false]) {
    const mask = new Uint8Array(smooth.length);
    for (let i = 0; i < smooth.length; i++) {
      const v = smooth[i] as number;
      mask[i] = (light ? v > threshold : v <= threshold) ? 1 : 0;
    }
    const detection = judge(largestRegion(mask, frame.width), frame, options);
    if (detection && (!best || detection.fill > best.fill)) best = detection;
  }
  return best;
}
