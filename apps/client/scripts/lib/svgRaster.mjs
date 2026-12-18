import { deflateSync, crc32 } from 'node:zlib';

/**
 * A small SVG renderer for the app icons. It reads the subset the icon sources use: `rect` (with
 * `rx`), `circle` and `polygon` filled with `#rgb` or `#rrggbb`, painted in document order;
 * `data-erase="1"` removes what is below instead of painting. Anything else is an error, so a
 * source cannot silently render wrong. No dependencies: no binary is downloaded for the icons.
 */

const SHAPES = new Set(['rect', 'circle', 'polygon']);
const IGNORED = new Set(['svg', 'title', 'desc']);
const SAMPLES = 4;

function attributes(text) {
  const attrs = {};
  for (const m of text.matchAll(/([\w:-]+)\s*=\s*"([^"]*)"/g)) attrs[m[1]] = m[2];
  return attrs;
}

function parseColor(value) {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(value ?? '');
  if (!m) throw new Error(`Unsupported fill "${value}": use #rgb or #rrggbb`);
  const hex = m[1].length === 3 ? [...m[1]].map((c) => c + c).join('') : m[1];
  return [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16));
}

function number(attrs, name, fallback) {
  const raw = attrs[name];
  if (raw === undefined) {
    if (fallback === undefined) throw new Error(`Missing attribute ${name}`);
    return fallback;
  }
  const value = Number(raw);
  if (!Number.isFinite(value)) throw new Error(`Attribute ${name}="${raw}" is not a number`);
  return value;
}

function shapeOf(tag, attrs) {
  if (tag === 'circle') {
    return {
      kind: 'circle',
      cx: number(attrs, 'cx'),
      cy: number(attrs, 'cy'),
      r: number(attrs, 'r'),
    };
  }
  if (tag === 'rect') {
    const w = number(attrs, 'width');
    const h = number(attrs, 'height');
    const rx = Math.min(number(attrs, 'rx', 0), w / 2, h / 2);
    return { kind: 'rect', x: number(attrs, 'x', 0), y: number(attrs, 'y', 0), w, h, rx };
  }
  const nums = (attrs.points ?? '')
    .split(/[\s,]+/)
    .filter(Boolean)
    .map(Number);
  if (nums.length < 6 || nums.length % 2 || nums.some((n) => !Number.isFinite(n))) {
    throw new Error('polygon needs at least three valid points');
  }
  const points = [];
  for (let i = 0; i < nums.length; i += 2) points.push([nums[i], nums[i + 1]]);
  return { kind: 'polygon', points };
}

/** The shapes of an SVG document in paint order, plus its square size from the viewBox. */
export function parseSvg(svg) {
  const view = /viewBox="\s*0\s+0\s+(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)\s*"/.exec(svg);
  if (!view) throw new Error('The svg needs viewBox="0 0 W H"');
  const shapes = [];
  for (const m of svg.matchAll(/<([a-zA-Z]+)\b([^>]*?)\/?>/g)) {
    const tag = m[1];
    if (IGNORED.has(tag)) continue;
    if (!SHAPES.has(tag)) throw new Error(`Unsupported svg element <${tag}>`);
    const attrs = attributes(m[2]);
    shapes.push({
      ...shapeOf(tag, attrs),
      color: parseColor(attrs.fill),
      erase: attrs['data-erase'] === '1',
    });
  }
  return { width: Number(view[1]), height: Number(view[2]), shapes };
}

function insideRect(s, x, y) {
  if (x < s.x || y < s.y || x > s.x + s.w || y > s.y + s.h) return false;
  if (s.rx === 0) return true;
  const dx = Math.max(s.x + s.rx - x, 0, x - (s.x + s.w - s.rx));
  const dy = Math.max(s.y + s.rx - y, 0, y - (s.y + s.h - s.rx));
  return dx * dx + dy * dy <= s.rx * s.rx;
}

function insidePolygon(points, x, y) {
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const [xi, yi] = points[i];
    const [xj, yj] = points[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function contains(s, x, y) {
  if (s.kind === 'circle') return (x - s.cx) ** 2 + (y - s.cy) ** 2 <= s.r ** 2;
  if (s.kind === 'rect') return insideRect(s, x, y);
  return insidePolygon(s.points, x, y);
}

function boundsOf(s) {
  if (s.kind === 'circle') return [s.cx - s.r, s.cy - s.r, s.cx + s.r, s.cy + s.r];
  if (s.kind === 'rect') return [s.x, s.y, s.x + s.w, s.y + s.h];
  const xs = s.points.map((p) => p[0]);
  const ys = s.points.map((p) => p[1]);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}

function coverage(s, px, py, scale) {
  let hit = 0;
  for (let sy = 0; sy < SAMPLES; sy++) {
    for (let sx = 0; sx < SAMPLES; sx++) {
      const x = (px + (sx + 0.5) / SAMPLES) / scale;
      const y = (py + (sy + 0.5) / SAMPLES) / scale;
      if (contains(s, x, y)) hit++;
    }
  }
  return hit / (SAMPLES * SAMPLES);
}

function paint(buf, i, color, cov) {
  const dstA = buf[i + 3] / 255;
  const outA = cov + dstA * (1 - cov);
  for (let c = 0; c < 3; c++) {
    const mixed = color[c] * cov + buf[i + c] * dstA * (1 - cov);
    buf[i + c] = outA === 0 ? 0 : Math.round(mixed / outA);
  }
  buf[i + 3] = Math.round(outA * 255);
}

/** Draws one shape into the buffer, pixel by pixel inside its bounds. */
function drawShape(buf, size, scale, s) {
  const [x0, y0, x1, y1] = boundsOf(s).map((v) => v * scale);
  const xs = [Math.max(0, Math.floor(x0)), Math.min(size - 1, Math.ceil(x1))];
  for (let py = Math.max(0, Math.floor(y0)); py <= Math.min(size - 1, Math.ceil(y1)); py++) {
    for (let px = xs[0]; px <= xs[1]; px++)
      paintPixel(buf, (py * size + px) * 4, s, coverage(s, px, py, scale));
  }
}

function paintPixel(buf, i, s, cov) {
  if (cov === 0) return;
  if (s.erase) buf[i + 3] = Math.round(buf[i + 3] * (1 - cov));
  else paint(buf, i, s.color, cov);
}

/** Renders a document to RGBA bytes at `size` pixels wide (square documents only). */
export function renderRgba(svg, size) {
  const doc = parseSvg(svg);
  if (doc.width !== doc.height) throw new Error('Only square documents are supported');
  const buf = Buffer.alloc(size * size * 4);
  for (const s of doc.shapes) drawShape(buf, size, size / doc.width, s);
  return buf;
}

function chunk(type, data) {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(data.length, 0);
  head.write(type, 4, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), data])), 0);
  return Buffer.concat([head, data, crc]);
}

/** A PNG file (8-bit RGBA, no filter) of square RGBA bytes. */
export function encodePng(rgba, size) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const rows = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++)
    rgba.copy(rows, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(rows, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/** Width and height from the header of a PNG file. */
export function pngSize(bytes) {
  const signature = bytes.subarray(0, 8).toString('hex');
  if (signature !== '89504e470d0a1a0a') throw new Error('Not a PNG file');
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
}
