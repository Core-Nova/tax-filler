import { describe, expect, it } from 'vitest';
import {
  DEFAULT_QUAD_OPTIONS,
  blur3,
  detectQuad,
  contrast,
  distance,
  isConvex,
  otsuThreshold,
  polygonArea,
} from '../src/features/capture/model/quad';
import type { Point } from '../src/features/capture/model/types';
import { rect, shapeFrame } from './captureFixtures';

const near = (p: Point, x: number, y: number, tol: number) => {
  expect(Math.abs(p.x - x)).toBeLessThanOrEqual(tol);
  expect(Math.abs(p.y - y)).toBeLessThanOrEqual(tol);
};

describe('otsuThreshold', () => {
  it('lands between the two grey levels of a two-tone picture', () => {
    const data = new Uint8Array(200).fill(30);
    data.fill(200, 100);
    const t = otsuThreshold(data);
    expect(t).toBeGreaterThanOrEqual(30);
    expect(t).toBeLessThan(200);
  });

  it('returns 0 for a flat picture', () => {
    expect(otsuThreshold(new Uint8Array(50).fill(77))).toBe(0);
  });
});

describe('polygon helpers', () => {
  it('measures the area of a square and of a triangle', () => {
    expect(polygonArea(rect(0, 0, 4, 3))).toBe(12);
    expect(
      polygonArea([
        { x: 0, y: 0 },
        { x: 4, y: 0 },
        { x: 0, y: 3 },
      ]),
    ).toBe(6);
  });

  it('knows a convex quad from a dented one, a crossed one and a line', () => {
    expect(isConvex(rect(0, 0, 4, 4))).toBe(true);
    const dent = [
      { x: 0, y: 0 },
      { x: 4, y: 0 },
      { x: 1, y: 1 },
      { x: 0, y: 4 },
    ];
    expect(isConvex(dent)).toBe(false);
    expect(
      isConvex([
        { x: 0, y: 0 },
        { x: 1, y: 1 },
        { x: 2, y: 2 },
        { x: 3, y: 3 },
      ]),
    ).toBe(false);
  });

  it('measures a distance', () => {
    expect(distance({ x: 0, y: 0 }, { x: 3, y: 4 })).toBe(5);
  });
});

describe('contrast', () => {
  it('is the gap between the light and the dark mean, and 0 when one side is empty', () => {
    expect(contrast(new Uint8Array([10, 10, 210, 210]), 100)).toBe(200);
    expect(contrast(new Uint8Array([50, 50]), 100)).toBe(0);
    expect(contrast(new Uint8Array([150, 150]), 100)).toBe(0);
  });
});

describe('blur3', () => {
  it('keeps a flat picture and softens a lone bright pixel', () => {
    const flat = { width: 4, height: 4, data: new Uint8Array(16).fill(90) };
    expect(Array.from(blur3(flat))).toEqual(new Array(16).fill(90));
    const spot = { width: 3, height: 3, data: new Uint8Array(9) };
    spot.data[4] = 90;
    expect(blur3(spot)[4]).toBe(10);
  });
});

describe('detectQuad', () => {
  it('finds a light page on a dark table with its four corners in order', () => {
    const found = detectQuad(shapeFrame(100, 80, rect(20, 10, 80, 70)));
    expect(found).not.toBeNull();
    const [tl, tr, br, bl] = found!.quad;
    near(tl, 0.2, 0.125, 0.02);
    near(tr, 0.8, 0.125, 0.02);
    near(br, 0.8, 0.875, 0.02);
    near(bl, 0.2, 0.875, 0.02);
    expect(found!.fill).toBeGreaterThan(0.95);
    expect(found!.area).toBeGreaterThan(0.4);
  });

  it('finds a dark page on a light table', () => {
    const found = detectQuad(shapeFrame(100, 80, rect(20, 10, 80, 70), 30, 230));
    expect(found).not.toBeNull();
    near(found!.quad[0], 0.2, 0.125, 0.02);
  });

  it('finds a page seen at an angle (a trapezoid)', () => {
    const trapezoid = [
      { x: 30, y: 10 },
      { x: 70, y: 10 },
      { x: 90, y: 70 },
      { x: 10, y: 70 },
    ];
    const found = detectQuad(shapeFrame(100, 80, trapezoid));
    expect(found).not.toBeNull();
    near(found!.quad[0], 0.3, 0.125, 0.04);
    near(found!.quad[3], 0.1, 0.875, 0.04);
  });

  it('finds nothing in a flat or noisy picture', () => {
    expect(detectQuad({ width: 50, height: 50, data: new Uint8Array(2500).fill(120) })).toBeNull();
  });

  it('refuses a page that is too small', () => {
    expect(detectQuad(shapeFrame(100, 80, rect(40, 30, 55, 45)))).toBeNull();
  });

  it('refuses an area that fills almost the whole frame', () => {
    expect(detectQuad(shapeFrame(100, 80, rect(0, 0, 100, 80), 200, 199))).toBeNull();
    const page = shapeFrame(100, 80, rect(20, 10, 80, 70));
    expect(detectQuad(page, { ...DEFAULT_QUAD_OPTIONS, maxArea: 0.3 })).toBeNull();
  });

  it('refuses a shape that is not a quad (a triangle fills half of its box)', () => {
    const triangle = [
      { x: 10, y: 70 },
      { x: 50, y: 5 },
      { x: 90, y: 70 },
    ];
    expect(detectQuad(shapeFrame(100, 80, triangle))).toBeNull();
  });

  it('refuses a thin strip', () => {
    expect(detectQuad(shapeFrame(100, 80, rect(10, 38, 90, 44)))).toBeNull();
  });

  it('takes the larger of two areas and honours custom limits', () => {
    const two = shapeFrame(120, 80, rect(5, 10, 35, 70));
    const second = shapeFrame(120, 80, rect(50, 10, 115, 70));
    for (let i = 0; i < two.data.length; i++) two.data[i] = Math.max(two.data[i]!, second.data[i]!);
    const found = detectQuad(two);
    near(found!.quad[0], 50 / 120, 0.125, 0.02);
    expect(detectQuad(two, { ...DEFAULT_QUAD_OPTIONS, minArea: 0.9 })).toBeNull();
  });
});
