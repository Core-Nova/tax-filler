/**
 * Perspective correction: the page found in the picture (any four corners) is stretched onto a
 * straight rectangle. The map from the rectangle back into the picture is a homography solved from
 * the four corner pairs; every output pixel is read from the picture with bilinear sampling. Pure.
 */
import { distance } from './quad';
import type { Point, Quad, RgbaImage } from './types';

/** Solves `a x = b` for a square system by Gaussian elimination with row pivoting. */
export function solveLinear(a: number[][], b: number[]): number[] {
  const n = b.length;
  const m = a.map((row, i) => [...row, b[i] as number]);
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let r = col + 1; r < n; r++) {
      if (
        Math.abs((m[r] as number[])[col] as number) >
        Math.abs((m[pivot] as number[])[col] as number)
      )
        pivot = r;
    }
    [m[col], m[pivot]] = [m[pivot] as number[], m[col] as number[]];
    const head = (m[col] as number[])[col] as number;
    if (Math.abs(head) < 1e-12) throw new Error('degenerate_quad');
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const factor = ((m[r] as number[])[col] as number) / head;
      for (let c = col; c <= n; c++) {
        (m[r] as number[])[c] =
          ((m[r] as number[])[c] as number) - factor * ((m[col] as number[])[c] as number);
      }
    }
  }
  return m.map((row, i) => (row[n] as number) / (row[i] as number));
}

/** The eight numbers of the map from (u, v) in `from` to (x, y) in `to`: x = (a u + b v + c) / (g u + h v + 1) ... */
export function homography(from: readonly Point[], to: readonly Point[]): number[] {
  const rows: number[][] = [];
  const rhs: number[] = [];
  for (let i = 0; i < 4; i++) {
    const { x: u, y: v } = from[i] as Point;
    const { x, y } = to[i] as Point;
    rows.push([u, v, 1, 0, 0, 0, -u * x, -v * x]);
    rhs.push(x);
    rows.push([0, 0, 0, u, v, 1, -u * y, -v * y]);
    rhs.push(y);
  }
  return solveLinear(rows, rhs);
}

export function applyHomography(h: readonly number[], u: number, v: number): Point {
  const d = (h[6] as number) * u + (h[7] as number) * v + 1;
  return {
    x: ((h[0] as number) * u + (h[1] as number) * v + (h[2] as number)) / d,
    y: ((h[3] as number) * u + (h[4] as number) * v + (h[5] as number)) / d,
  };
}

/** The size of the straightened page: the longer of each pair of opposite sides, the long side capped at `maxEdge`. */
export function outputSize(
  quad: Quad,
  picture: { width: number; height: number },
  maxEdge: number,
): { width: number; height: number } {
  const px = quad.map((p) => ({ x: p.x * picture.width, y: p.y * picture.height })) as Point[];
  const [tl, tr, br, bl] = px as [Point, Point, Point, Point];
  let width = Math.max(distance(tl, tr), distance(bl, br));
  let height = Math.max(distance(tl, bl), distance(tr, br));
  const scale = Math.min(1, maxEdge / Math.max(width, height));
  width = Math.max(1, Math.round(width * scale));
  height = Math.max(1, Math.round(height * scale));
  return { width, height };
}

function sample(img: RgbaImage, x: number, y: number, out: Uint8Array, at: number): void {
  const cx = Math.min(Math.max(x, 0), img.width - 1);
  const cy = Math.min(Math.max(y, 0), img.height - 1);
  const x0 = Math.floor(cx);
  const y0 = Math.floor(cy);
  const x1 = Math.min(x0 + 1, img.width - 1);
  const y1 = Math.min(y0 + 1, img.height - 1);
  const fx = cx - x0;
  const fy = cy - y0;
  for (let c = 0; c < 4; c++) {
    const p00 = img.data[(y0 * img.width + x0) * 4 + c] as number;
    const p10 = img.data[(y0 * img.width + x1) * 4 + c] as number;
    const p01 = img.data[(y1 * img.width + x0) * 4 + c] as number;
    const p11 = img.data[(y1 * img.width + x1) * 4 + c] as number;
    const top = p00 + (p10 - p00) * fx;
    const bottom = p01 + (p11 - p01) * fx;
    out[at + c] = Math.round(top + (bottom - top) * fy);
  }
}

/** Cuts the page out of `img` and straightens it; the long side is at most `maxEdge` pixels. */
export function warpPerspective(img: RgbaImage, quad: Quad, maxEdge: number): RgbaImage {
  const { width, height } = outputSize(quad, img, maxEdge);
  const target: Point[] = [
    { x: 0, y: 0 },
    { x: width - 1, y: 0 },
    { x: width - 1, y: height - 1 },
    { x: 0, y: height - 1 },
  ];
  const source = quad.map((p) => ({ x: p.x * (img.width - 1), y: p.y * (img.height - 1) }));
  const h = homography(target, source);
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const p = applyHomography(h, x, y);
      sample(img, p.x, p.y, data, (y * width + x) * 4);
    }
  }
  return { width, height, data };
}
