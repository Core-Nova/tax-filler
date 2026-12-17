import { describe, expect, it } from 'vitest';
import { analyseJpeg, judgeFrame } from '../src/features/capture/model/analyse';
import {
  FIRST_SETTING,
  MIN_EDGE,
  MIN_QUALITY,
  PAGE_BYTES,
  nextAttempt,
  pageBudget,
  withinLimit,
} from '../src/features/capture/model/budget';
import {
  bytesFromBase64,
  decodeJpeg,
  encodeJpeg,
  grayOf,
  toGrayFrame,
} from '../src/features/capture/model/imaging';
import {
  MAX_PAGES,
  type ScanPage,
  addPage,
  canAddPage,
  movePage,
  nextPageId,
  removePage,
  replacePage,
  scanFileName,
  shiftPage,
} from '../src/features/capture/model/pages';
import { buildPdf } from '../src/features/capture/model/pdf';
import { ScanError, buildScan, renderPage } from '../src/features/capture/model/scan';
import {
  EMPTY_SESSION,
  type SessionState,
  sessionReducer,
} from '../src/features/capture/model/session';
import { laplacianVariance, isSharp } from '../src/features/capture/model/sharpness';
import { StabilityTracker, maxCornerShift } from '../src/features/capture/model/stability';
import { FULL_FRAME, type Quad } from '../src/features/capture/model/types';
import {
  applyHomography,
  homography,
  outputSize,
  solveLinear,
  warpPerspective,
} from '../src/features/capture/model/warp';
import { MAX_UPLOAD_BYTES } from '../src/documents/logic';
import { rect, rgba, shapeFrame, stripes } from './captureFixtures';

const quadAt = (shift = 0): Quad => [
  { x: 0.2 + shift, y: 0.2 },
  { x: 0.8 + shift, y: 0.2 },
  { x: 0.8 + shift, y: 0.8 },
  { x: 0.2 + shift, y: 0.8 },
];

describe('sharpness', () => {
  it('is high for stripes, zero for a flat frame and 0 for a frame too small to measure', () => {
    expect(laplacianVariance(stripes(40, 30, 2))).toBeGreaterThan(1000);
    expect(laplacianVariance({ width: 10, height: 10, data: new Uint8Array(100).fill(90) })).toBe(
      0,
    );
    expect(laplacianVariance({ width: 2, height: 2, data: new Uint8Array(4) })).toBe(0);
  });

  it('calls a frame sharp or blurred against a limit', () => {
    expect(isSharp(stripes(40, 30, 2))).toBe(true);
    expect(isSharp({ width: 10, height: 10, data: new Uint8Array(100).fill(90) })).toBe(false);
    expect(isSharp(stripes(40, 30, 2), 1e9)).toBe(false);
  });

  it('is lower for a blurred copy of the same picture', () => {
    const sharp = stripes(40, 30, 2);
    const soft = { ...sharp, data: sharp.data.map((_, i) => 128 + (sharp.data[i]! - 128) * 0.1) };
    expect(laplacianVariance(soft)).toBeLessThan(laplacianVariance(sharp) / 50);
  });
});

describe('StabilityTracker', () => {
  it('asks for the picture after N steady sharp frames and not before', () => {
    const t = new StabilityTracker({ frames: 3, tolerance: 0.02 });
    expect(t.push(quadAt(), true)).toMatchObject({
      stableFrames: 1,
      ready: false,
      hint: 'hold_steady',
    });
    expect(t.push(quadAt(0.005), true).stableFrames).toBe(2);
    expect(t.push(quadAt(0.01), true)).toMatchObject({
      stableFrames: 3,
      ready: true,
      hint: 'capturing',
    });
  });

  it('starts again when the page moves, is lost or the frame is blurred', () => {
    const t = new StabilityTracker({ frames: 3, tolerance: 0.02 });
    t.push(quadAt(), true);
    t.push(quadAt(), true);
    expect(t.push(quadAt(0.2), true).stableFrames).toBe(1);
    expect(t.push(quadAt(0.2), false)).toMatchObject({
      stableFrames: 0,
      hint: 'too_blurry',
      ready: false,
    });
    expect(t.push(null, true)).toMatchObject({ stableFrames: 0, hint: 'searching' });
    expect(t.push(quadAt(), true).stableFrames).toBe(1);
    t.reset();
    expect(t.push(quadAt(), true).stableFrames).toBe(1);
  });

  it('uses defaults and measures the largest corner shift', () => {
    expect(new StabilityTracker().push(quadAt(), true).stableFrames).toBe(1);
    expect(maxCornerShift(quadAt(), quadAt(0.1))).toBeCloseTo(0.1);
    expect(maxCornerShift(quadAt(), quadAt())).toBe(0);
  });
});

const page = (id: string): ScanPage => ({
  id,
  uri: `file:///${id}.jpg`,
  width: 10,
  height: 10,
  quad: FULL_FRAME,
});
const ids = (pages: ScanPage[]) => pages.map((p) => p.id);

describe('pages', () => {
  it('adds, removes and replaces pages without touching the others', () => {
    let pages = addPage([], page('a'));
    pages = addPage(pages, page('b'));
    expect(ids(pages)).toEqual(['a', 'b']);
    expect(ids(removePage(pages, 'a'))).toEqual(['b']);
    const swapped = replacePage(pages, 'a', {
      uri: 'file:///new.jpg',
      width: 1,
      height: 1,
      quad: FULL_FRAME,
    });
    expect(swapped.map((p) => [p.id, p.uri])).toEqual([
      ['a', 'file:///new.jpg'],
      ['b', 'file:///b.jpg'],
    ]);
    expect(replacePage(pages, 'zzz', page('q'))).toEqual(pages);
  });

  it('refuses a page past the limit', () => {
    const full = Array.from({ length: MAX_PAGES }, (_, i) => page(`p${i}`));
    expect(canAddPage(full)).toBe(false);
    expect(addPage(full, page('x'))).toHaveLength(MAX_PAGES);
    expect(canAddPage(full.slice(1))).toBe(true);
  });

  it('moves pages, ignoring positions outside the list', () => {
    const pages = ['a', 'b', 'c'].map(page);
    expect(ids(movePage(pages, 0, 2))).toEqual(['b', 'c', 'a']);
    expect(ids(movePage(pages, 2, 0))).toEqual(['c', 'a', 'b']);
    expect(ids(movePage(pages, 1, 1))).toEqual(['a', 'b', 'c']);
    expect(ids(movePage(pages, -1, 1))).toEqual(['a', 'b', 'c']);
    expect(ids(movePage(pages, 0, 3))).toEqual(['a', 'b', 'c']);
    expect(ids(movePage(pages, 3, 0))).toEqual(['a', 'b', 'c']);
    expect(ids(movePage(pages, 0, -1))).toEqual(['a', 'b', 'c']);
  });

  it('shifts a page one place and stops at the ends and for unknown ids', () => {
    const pages = ['a', 'b', 'c'].map(page);
    expect(ids(shiftPage(pages, 'b', -1))).toEqual(['b', 'a', 'c']);
    expect(ids(shiftPage(pages, 'b', 1))).toEqual(['a', 'c', 'b']);
    expect(ids(shiftPage(pages, 'a', -1))).toEqual(['a', 'b', 'c']);
    expect(ids(shiftPage(pages, 'c', 1))).toEqual(['a', 'b', 'c']);
    expect(ids(shiftPage(pages, 'nope', 1))).toEqual(['a', 'b', 'c']);
  });

  it('numbers new pages past the ones in use', () => {
    expect(nextPageId([])).toBe('p1');
    expect(nextPageId([page('p1'), page('p2')])).toBe('p3');
    expect(nextPageId([page('p2')])).toBe('p3');
    expect(nextPageId([page('p1'), page('p3')])).toBe('p4');
    expect(nextPageId([page('x'), page('p2')])).toBe('p3');
  });

  it('names a scan by its page count', () => {
    expect(scanFileName(1, 'ab')).toEqual({ name: 'scan-ab.jpg', type: 'image/jpeg' });
    expect(scanFileName(3, 'ab')).toEqual({ name: 'scan-ab.pdf', type: 'application/pdf' });
  });
});

const shot = (uri: string) => ({ uri, width: 10, height: 10, quad: FULL_FRAME });
const run = (actions: Parameters<typeof sessionReducer>[1][], from: SessionState = EMPTY_SESSION) =>
  actions.reduce(sessionReducer, from);

describe('session reducer', () => {
  it('adds shots and selects the newest', () => {
    const s = run([
      { type: 'shot', shot: shot('a') },
      { type: 'shot', shot: shot('b') },
    ]);
    expect(s.pages.map((p) => p.uri)).toEqual(['a', 'b']);
    expect(s.selectedId).toBe('p2');
  });

  it('ignores a shot when the list is full', () => {
    const full = run(
      Array.from({ length: MAX_PAGES + 1 }, (_, i) => ({
        type: 'shot' as const,
        shot: shot(`u${i}`),
      })),
    );
    expect(full.pages).toHaveLength(MAX_PAGES);
  });

  it('retakes a page in place and then goes back to adding', () => {
    const s = run([
      { type: 'shot', shot: shot('a') },
      { type: 'shot', shot: shot('b') },
      { type: 'retake', id: 'p1' },
      { type: 'shot', shot: shot('a2') },
      { type: 'shot', shot: shot('c') },
    ]);
    expect(s.pages.map((p) => [p.id, p.uri])).toEqual([
      ['p1', 'a2'],
      ['p2', 'b'],
      ['p3', 'c'],
    ]);
    expect(s.retakeId).toBeNull();
  });

  it('can cancel a retake and ignores a retake of an unknown page', () => {
    const base = run([{ type: 'shot', shot: shot('a') }]);
    expect(run([{ type: 'retake', id: 'p1' }], base).retakeId).toBe('p1');
    expect(run([{ type: 'retake', id: 'p1' }, { type: 'cancelRetake' }], base).retakeId).toBeNull();
    expect(run([{ type: 'retake', id: 'zzz' }], base)).toBe(base);
  });

  it('removes a page and clears the selection or retake that pointed at it', () => {
    const base = run([
      { type: 'shot', shot: shot('a') },
      { type: 'shot', shot: shot('b') },
    ]);
    const removed = run(
      [
        { type: 'retake', id: 'p2' },
        { type: 'remove', id: 'p2' },
      ],
      base,
    );
    expect(removed.pages.map((p) => p.id)).toEqual(['p1']);
    expect(removed.selectedId).toBeNull();
    expect(removed.retakeId).toBeNull();
    const other = run(
      [
        { type: 'select', id: 'p2' },
        { type: 'remove', id: 'p1' },
      ],
      base,
    );
    expect(other.selectedId).toBe('p2');
  });

  it('reorders and selects', () => {
    const base = run([
      { type: 'shot', shot: shot('a') },
      { type: 'shot', shot: shot('b') },
    ]);
    expect(run([{ type: 'shift', id: 'p2', step: -1 }], base).pages.map((p) => p.id)).toEqual([
      'p2',
      'p1',
    ]);
    expect(run([{ type: 'select', id: null }], base).selectedId).toBeNull();
  });

  it('imports several pages at once and drops a pending retake', () => {
    const base = run([
      { type: 'shot', shot: shot('a') },
      { type: 'retake', id: 'p1' },
    ]);
    const s = run([{ type: 'import', shots: [shot('x'), shot('y')] }], base);
    expect(s.pages.map((p) => p.uri)).toEqual(['a', 'x', 'y']);
    expect(s.retakeId).toBeNull();
  });
});

describe('budget', () => {
  it('gives one page 3 MB and shares the limit between many pages', () => {
    expect(pageBudget(1)).toBe(PAGE_BYTES);
    expect(pageBudget(0)).toBe(PAGE_BYTES);
    expect(pageBudget(5)).toBe(PAGE_BYTES);
    const ten = pageBudget(10);
    expect(ten).toBeLessThan(PAGE_BYTES);
    expect(ten * 10).toBeLessThan(MAX_UPLOAD_BYTES);
    expect(pageBudget(100000)).toBe(0);
    expect(pageBudget(2, 1000)).toBe(0);
    expect(pageBudget(1, 1000)).toBe(950);
  });

  it('lowers the quality first, then the size, then gives up', () => {
    expect(nextAttempt(100, 200, FIRST_SETTING)).toEqual({ kind: 'fits' });
    expect(nextAttempt(200, 200, FIRST_SETTING)).toEqual({ kind: 'fits' });
    let setting = FIRST_SETTING;
    const seen: number[] = [];
    for (let i = 0; i < 50; i++) {
      const a = nextAttempt(1e9, 1, setting);
      if (a.kind !== 'retry') {
        expect(a.kind).toBe('give_up');
        break;
      }
      seen.push(a.setting.quality);
      setting = a.setting;
    }
    expect(Math.min(...seen)).toBeGreaterThanOrEqual(MIN_QUALITY - 1e-9);
    expect(setting.maxEdge).toBeGreaterThanOrEqual(MIN_EDGE);
    expect(setting.maxEdge).toBeLessThan(FIRST_SETTING.maxEdge);
    expect(nextAttempt(1e9, 1, { quality: 0.5, maxEdge: 1100 })).toEqual({ kind: 'give_up' });
  });

  it('checks the final size against the limit', () => {
    expect(withinLimit(1)).toBe(true);
    expect(withinLimit(MAX_UPLOAD_BYTES)).toBe(true);
    expect(withinLimit(MAX_UPLOAD_BYTES + 1)).toBe(false);
    expect(withinLimit(0)).toBe(false);
  });
});

const text = (bytes: Uint8Array) => Array.from(bytes, (b) => String.fromCharCode(b)).join('');
describe('buildPdf', () => {
  const jpeg = encodeJpeg(
    rgba(8, 6, () => [200, 30, 30]),
    0.8,
  );

  it('wraps every page picture untouched, with a page tree and a valid cross-reference table', () => {
    const pdf = buildPdf([
      { jpeg, width: 8, height: 6 },
      { jpeg, width: 8, height: 6 },
    ]);
    const s = text(pdf);
    expect(s.startsWith('%PDF-1.4')).toBe(true);
    expect(s.trimEnd().endsWith('%%EOF')).toBe(true);
    expect(s).toContain('/Count 2');
    expect(s).toContain('/Filter /DCTDecode');
    const offset = Number(/startxref\n(\d+)/.exec(s)![1]);
    expect(s.slice(offset, offset + 4)).toBe('xref');
    // each recorded offset points at its own object
    const entries = [...s.slice(offset).matchAll(/(\d{10}) 00000 n/g)].map((m) => Number(m[1]));
    entries.forEach((at, i) => expect(s.slice(at, at + 8)).toBe(`${i + 1} 0 obj\n`));
    expect(pdf.length).toBeGreaterThan(jpeg.length * 2);
  });

  it('refuses an empty list', () => {
    expect(() => buildPdf([])).toThrow('no_pages');
  });
});

describe('warp', () => {
  it('solves a linear system and refuses a singular one', () => {
    expect(
      solveLinear(
        [
          [2, 0],
          [0, 4],
        ],
        [2, 8],
      ),
    ).toEqual([1, 2]);
    expect(
      solveLinear(
        [
          [0, 1],
          [1, 0],
        ],
        [3, 5],
      ),
    ).toEqual([5, 3]);
    expect(() =>
      solveLinear(
        [
          [1, 1],
          [1, 1],
        ],
        [1, 2],
      ),
    ).toThrow('degenerate_quad');
  });

  it('maps the corners of a rectangle onto a quad', () => {
    const from = [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 10, y: 10 },
      { x: 0, y: 10 },
    ];
    const to = [
      { x: 5, y: 5 },
      { x: 25, y: 8 },
      { x: 22, y: 30 },
      { x: 3, y: 28 },
    ];
    const h = homography(from, to);
    from.forEach((p, i) => {
      const q = applyHomography(h, p.x, p.y);
      expect(q.x).toBeCloseTo(to[i]!.x, 6);
      expect(q.y).toBeCloseTo(to[i]!.y, 6);
    });
  });

  it('sizes the output from the longer opposite sides and caps the long side', () => {
    expect(outputSize(quadAt(), { width: 100, height: 200 }, 1000)).toEqual({
      width: 60,
      height: 120,
    });
    expect(outputSize(quadAt(), { width: 1000, height: 2000 }, 600)).toEqual({
      width: 300,
      height: 600,
    });
    const tiny: Quad = [
      { x: 0, y: 0 },
      { x: 0, y: 0 },
      { x: 0, y: 0 },
      { x: 0, y: 0 },
    ];
    expect(outputSize(tiny, { width: 10, height: 10 }, 100)).toEqual({ width: 1, height: 1 });
  });

  it('cuts a coloured block out of a picture and straightens it', () => {
    // red block at x 20..59, y 10..49 on blue; the quad is the block itself
    const img = rgba(80, 60, (x, y) =>
      x >= 20 && x < 60 && y >= 10 && y < 50 ? [250, 0, 0] : [0, 0, 250],
    );
    const block: Quad = [
      { x: 20.5 / 79, y: 10.5 / 59 },
      { x: 59 / 79, y: 10.5 / 59 },
      { x: 59 / 79, y: 49 / 59 },
      { x: 20.5 / 79, y: 49 / 59 },
    ];
    const out = warpPerspective(img, block, 1000);
    expect(out.width).toBeGreaterThan(30);
    const mid = ((out.height >> 1) * out.width + (out.width >> 1)) * 4;
    expect(out.data[mid]).toBeGreaterThan(200);
    expect(out.data[mid + 2]).toBeLessThan(60);
    const corner = 0;
    expect(out.data[corner]).toBeGreaterThan(150);
  });

  it('reads outside the picture as its nearest edge pixel', () => {
    const img = rgba(4, 4, () => [10, 20, 30]);
    const beyond: Quad = [
      { x: -0.5, y: -0.5 },
      { x: 1.5, y: -0.5 },
      { x: 1.5, y: 1.5 },
      { x: -0.5, y: 1.5 },
    ];
    const out = warpPerspective(img, beyond, 8);
    expect(Array.from(out.data.slice(0, 3))).toEqual([10, 20, 30]);
  });
});

describe('imaging', () => {
  it('round-trips colour pixels through a JPEG', () => {
    const img = rgba(16, 16, () => [220, 40, 40]);
    const back = decodeJpeg(encodeJpeg(img, 0.9));
    expect(back.width).toBe(16);
    expect(back.data[0]).toBeGreaterThan(190);
    expect(back.data[2]).toBeLessThan(80);
  });

  it('clamps the quality, shrinks to a grey frame and weighs green most', () => {
    const img = rgba(8, 8, () => [255, 255, 255]);
    expect(encodeJpeg(img, 5).length).toBeGreaterThan(encodeJpeg(img, 0).length - 1);
    expect(grayOf(255, 255, 255)).toBe(255);
    expect(grayOf(0, 255, 0)).toBeGreaterThan(grayOf(255, 0, 0));
    const big = rgba(64, 32, () => [100, 100, 100]);
    const g = toGrayFrame(big, 16);
    expect([g.width, g.height]).toEqual([16, 8]);
    expect(g.data[0]).toBe(100);
    expect(toGrayFrame(big, 640).width).toBe(64);
  });

  it('reads base64', () => {
    expect(Array.from(bytesFromBase64('AQID'))).toEqual([1, 2, 3]);
  });
});

describe('analyse', () => {
  it('finds the page and the sharpness in a preview JPEG', () => {
    const grey = shapeFrame(160, 120, rect(30, 20, 130, 100));
    const colour = rgba(160, 120, (x, y) => {
      const v = grey.data[y * 160 + x]!;
      return [v, v, v];
    });
    const verdict = analyseJpeg(encodeJpeg(colour, 0.9));
    expect(verdict.quad).not.toBeNull();
    expect(verdict.sharp).toBe(true);
  });

  it('treats unreadable bytes as nothing found', () => {
    expect(analyseJpeg(new Uint8Array([1, 2, 3]))).toEqual({
      quad: null,
      sharp: false,
      sharpness: 0,
    });
  });

  it('judges a flat frame as blurred with no page', () => {
    const v = judgeFrame({ width: 30, height: 30, data: new Uint8Array(900).fill(100) });
    expect(v).toMatchObject({ quad: null, sharp: false });
  });
});

describe('buildScan', () => {
  const picture = encodeJpeg(
    rgba(60, 40, (x) => (x < 30 ? [240, 240, 240] : [30, 30, 30])),
    0.9,
  );
  const io = {
    resized: [] as number[],
    resize(uri: string, maxEdge: number) {
      this.resized.push(maxEdge);
      return Promise.resolve({ uri: `${uri}#r` });
    },
    readBytes: () => Promise.resolve(picture),
  };

  it('makes one page a JPEG', async () => {
    const built = await buildScan([page('p1')], io, 'k1');
    expect(built.name).toBe('scan-k1.jpg');
    expect(built.type).toBe('image/jpeg');
    expect(built.bytes[0]).toBe(0xff);
    expect(io.resized[0]).toBe(FIRST_SETTING.maxEdge);
  });

  it('makes several pages one PDF in page order', async () => {
    const built = await buildScan([page('p1'), page('p2'), page('p3')], io, 'k2');
    expect(built.name).toBe('scan-k2.pdf');
    expect(Array.from(built.bytes.slice(0, 5), (b) => String.fromCharCode(b)).join('')).toBe(
      '%PDF-',
    );
  });

  it('refuses an empty scan', async () => {
    await expect(buildScan([], io, 'x')).rejects.toMatchObject({ code: 'scan_empty' });
  });

  it('tries smaller settings when a page is over its share, and gives up past the end', async () => {
    const tries: number[] = [];
    const counting = {
      resize: (uri: string, maxEdge: number) => {
        tries.push(maxEdge);
        return Promise.resolve({ uri });
      },
      readBytes: () => Promise.resolve(picture),
    };
    await expect(renderPage(page('p1'), counting, 10)).rejects.toBeInstanceOf(ScanError);
    expect(tries.length).toBeGreaterThan(3);
    expect(Math.min(...tries)).toBeLessThan(FIRST_SETTING.maxEdge);
    // a page that fits
    const ok = await renderPage(page('p1'), io, picture.length * 4);
    expect(ok.width).toBeGreaterThan(0);
  });

  it('refuses a file that is over the limit as a whole', async () => {
    await expect(buildScan([page('p1')], io, 'x', 10)).rejects.toMatchObject({
      code: 'scan_too_large',
    });
  });
});
