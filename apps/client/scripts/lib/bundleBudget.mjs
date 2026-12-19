// Pure parts of the bundle budgets (MB07): sizes, the +10 % rule and the comparison with a budget file.
import { gzipSync } from 'node:zlib';

/** The margin a new budget gets over what was measured. */
export const BUDGET_MARGIN = 1.1;

/** A budget figure: the measured size plus the margin, rounded up to a whole KiB. */
export function padBudget(measured) {
  return Math.ceil((measured * BUDGET_MARGIN) / 1024) * 1024;
}

/** The size of a buffer and of its gzip. */
export function sizesOf(bytes) {
  return { raw: bytes.length, gzip: gzipSync(bytes).length };
}

/** The names in `keys` whose measured value is above the budget; a key the budget lacks is not checked. */
export function overBudget(got, budget, keys) {
  return keys.filter((k) => budget[k] !== undefined && got[k] > budget[k]);
}

/** `1234567` as `1206 KB`. */
export function kb(n) {
  return `${(n / 1024).toFixed(0)} KB`;
}

// ---- what a first visit downloads (web) ---------------------------------------------------------------------------

/**
 * A chunk without the comments `--source-maps` adds at its end, so a measured export with maps weighs what the
 * served one (built without maps) weighs.
 */
export function withoutMapComments(code) {
  return code.replace(/(\n\/\/# (sourceMappingURL|debugId)=[^\n]*)+\n?$/, '');
}

/** The file names of the scripts index.html loads itself. */
export function htmlScripts(html) {
  return [...html.matchAll(/<script\b[^>]*\bsrc="([^"]+)"/g)].map((m) => m[1].split('/').pop());
}

/** The chunk whose source map names `source` (a path such as `src/app/index.tsx`); null when none does. */
export function chunkWithSource(maps, source) {
  const wanted = source.replace(/\\/g, '/');
  for (const [file, map] of maps) {
    const sections = map.sections ?? [{ map }];
    const has = sections.some((s) =>
      (s.map.sources ?? []).some((src) => src.replace(/\\/g, '/').endsWith(`/${wanted}`)),
    );
    if (has) return file;
  }
  return null;
}

/**
 * The files the runtime loads for an async chunk: the entry keeps, per lazily imported module, the list of chunk
 * URLs it needs (the chunk first, then the shared chunks it requires). A chunk without such a list loads alone.
 */
export function chunksToLoad(entryCode, chunk) {
  for (const m of entryCode.matchAll(/\[("[^"]*\.js"(?:,"[^"]*\.js")*)\]/g)) {
    const files = JSON.parse(`[${m[1]}]`).map((url) => url.split('/').pop());
    if (files[0] === chunk) return files;
  }
  return [chunk];
}

/**
 * Every file a first visit to the start route downloads: the scripts of index.html, then for each route module that
 * renders the start page (root layout, index) its chunk and the shared chunks that chunk requires.
 */
export function firstLoadFiles({ html, entryCode, maps, routes }) {
  const files = new Set(htmlScripts(html));
  for (const route of routes) {
    const chunk = chunkWithSource(maps, route);
    if (!chunk) continue; // bundled into the entry, which is counted already
    for (const file of chunksToLoad(entryCode, chunk)) files.add(file);
  }
  return [...files];
}
