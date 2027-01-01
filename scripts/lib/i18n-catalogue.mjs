// Reads and rewrites the client's message files (apps/client/src/i18n/*Messages.ts) without running them.
// A small tokenizer finds the `bg: { ... }` and `en: { ... }` blocks, the `'key': 'text'` entries in them and the
// `...otherMessages.bg` spreads that merge the files: in messages.ts, and in the tables that load later, which are found
// by their *Catalog.ts modules. Only the string literals of values are ever replaced, so the rest of a file stays as it
// is. Used by scripts/i18n-exchange.mjs and packages/e2e/tests/i18n.ts (types in i18n-catalogue.d.mts).
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const PUNCT_SKIP = /\s/;
const ID_CHAR = /[\w$]/;
const SIMPLE_ESCAPES = { n: '\n', t: '\t', r: '\r', b: '\b', f: '\f', v: '\v', 0: '\0' };

/** End index (exclusive) of a quoted literal that starts at `start`, honouring backslashes. */
function literalEnd(src, start, quote) {
  let i = start + 1;
  while (i < src.length && src[i] !== quote) i += src[i] === '\\' ? 2 : 1;
  return Math.min(i + 1, src.length);
}

/** One escape sequence at raw[i] (the character after the backslash); returns [text, charsUsed]. */
function decodeEscape(raw, i) {
  const c = raw[i];
  if (c === 'u' && raw[i + 1] === '{') {
    const close = raw.indexOf('}', i);
    return [String.fromCodePoint(parseInt(raw.slice(i + 2, close), 16)), close - i + 1];
  }
  if (c === 'u') return [String.fromCharCode(parseInt(raw.slice(i + 1, i + 5), 16)), 5];
  if (c === 'x') return [String.fromCharCode(parseInt(raw.slice(i + 1, i + 3), 16)), 3];
  if (c === '\n') return ['', 1];
  return [c in SIMPLE_ESCAPES ? SIMPLE_ESCAPES[c] : c, 1];
}

/** The text a string literal body stands for. */
export function decodeEscapes(raw) {
  let out = '';
  for (let i = 0; i < raw.length;) {
    if (raw[i] !== '\\') {
      out += raw[i++];
      continue;
    }
    const [text, used] = decodeEscape(raw, i + 1);
    out += text;
    i += 1 + used;
  }
  return out;
}

/** The next token at `i`, or null for white space and comments (then `end` says where to go on). */
function nextToken(src, i) {
  const c = src[i];
  if (PUNCT_SKIP.test(c)) return { skip: true, end: i + 1 };
  if (c === '/' && src[i + 1] === '/') {
    const nl = src.indexOf('\n', i);
    return { skip: true, end: nl < 0 ? src.length : nl };
  }
  if (c === '/' && src[i + 1] === '*') return { skip: true, end: src.indexOf('*/', i + 2) + 2 };
  if (c === "'" || c === '"' || c === '`') {
    const end = literalEnd(src, i, c);
    const type = c === '`' ? 'tmpl' : 'str';
    return { type, text: src.slice(i + 1, end - 1), quote: c, start: i, end };
  }
  if (ID_CHAR.test(c)) {
    let end = i + 1;
    while (end < src.length && ID_CHAR.test(src[end])) end++;
    return { type: 'id', text: src.slice(i, end), start: i, end };
  }
  const three = src.startsWith('...', i);
  return { type: 'p', text: three ? '...' : c, start: i, end: i + (three ? 3 : 1) };
}

/** All tokens of a TypeScript source, without white space and comments. */
export function tokenize(src) {
  const out = [];
  for (let i = 0; i < src.length;) {
    const tok = nextToken(src, i);
    if (!tok.skip) out.push(tok);
    i = tok.end;
  }
  return out;
}

const OPEN = new Set(['{', '[', '(']);
const CLOSE = new Set(['}', ']', ')']);

/** Splits the tokens between `open` (a `{`) and its matching `}` at the top level commas; returns segments and the index of the `}`. */
function splitBlock(tokens, open) {
  const segments = [];
  let current = [];
  let depth = 0;
  let i = open + 1;
  for (; i < tokens.length; i++) {
    const t = tokens[i];
    if (t.type === 'p' && depth === 0 && t.text === '}') break;
    if (t.type === 'p' && depth === 0 && t.text === ',') {
      segments.push(current);
      current = [];
      continue;
    }
    if (t.type === 'p' && OPEN.has(t.text)) depth++;
    if (t.type === 'p' && CLOSE.has(t.text)) depth--;
    current.push(t);
  }
  if (current.length > 0) segments.push(current);
  return { segments, close: i };
}

/** Key text of the first token of an entry, or null. */
function keyOf(tok) {
  if (tok.type === 'str') return decodeEscapes(tok.text);
  return tok.type === 'id' ? tok.text : null;
}

/** The value tokens "'a' + 'b'" as one entry value, or null when they are not only string literals. */
function stringValue(tokens) {
  const parts = [];
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    const expectString = i % 2 === 0;
    if (expectString && t.type !== 'str') return null;
    if (!expectString && !(t.type === 'p' && t.text === '+')) return null;
    if (expectString) parts.push(t);
  }
  if (parts.length === 0 || tokens.length % 2 === 0) return null;
  const value = parts.map((t) => decodeEscapes(t.text)).join('');
  return { value, start: parts[0].start, end: parts[parts.length - 1].end, quote: parts[0].quote };
}

/** One comma-separated segment of a language block: a spread, an entry, or an unparsed leftover. */
function parseSegment(seg) {
  if (seg[0].type === 'p' && seg[0].text === '...') {
    const ref = seg[1]?.text;
    const lang = seg[3]?.text;
    return seg.length === 4 && seg[2]?.text === '.' ? { spread: ref, lang } : { unparsed: ref };
  }
  const key = keyOf(seg[0]);
  const colon = seg[1]?.type === 'p' && seg[1].text === ':';
  if (key === null || !colon) return { unparsed: seg[0].text };
  // Strip "as const" style tails: only the value tokens up to `as` or `satisfies` count.
  const stop = seg.findIndex(
    (t, i) => i > 1 && t.type === 'id' && (t.text === 'as' || t.text === 'satisfies'),
  );
  const valueTokens = seg.slice(2, stop < 0 ? seg.length : stop);
  const value = stringValue(valueTokens);
  return value ? { key, ...value } : { unparsed: key };
}

/** The `bg`/`en` blocks of a source: [{ lang, items }], items in source order. */
export function findSections(src) {
  const tokens = tokenize(src);
  const sections = [];
  for (let i = 0; i + 2 < tokens.length; i++) {
    const [a, b, c] = [tokens[i], tokens[i + 1], tokens[i + 2]];
    const isLang = a.type === 'id' && (a.text === 'bg' || a.text === 'en');
    const opens =
      b.type === 'p' && (b.text === ':' || b.text === '=') && c.type === 'p' && c.text === '{';
    if (!isLang || !opens) continue;
    const { segments, close } = splitBlock(tokens, i + 2);
    sections.push({ lang: a.text, items: segments.filter((s) => s.length > 0).map(parseSegment) });
    i = close;
  }
  return sections;
}

/** The source text of every *.ts file in the i18n folder: Map file name -> text. */
export function readSources(dir) {
  const sources = new Map();
  for (const name of readdirSync(dir).filter((n) => n.endsWith('.ts'))) {
    sources.set(name, readFileSync(join(dir, name), 'utf8'));
  }
  return sources;
}

/** Parses message sources: Map name -> { src, sections, exports }. */
export function parseSources(sources) {
  const files = new Map();
  for (const [name, src] of sources) {
    const exports = [...src.matchAll(/export const (\w+)\s*=/g)].map((m) => m[1]);
    files.set(name, { src, sections: findSections(src), exports });
  }
  return files;
}

/** Entries of one language of a file, spreads of other files expanded in place (later wins). ctx: { files, byExport, problems }. */
function expand(ctx, name, lang, trail) {
  const out = [];
  const section = ctx.files.get(name)?.sections.find((s) => s.lang === lang);
  for (const item of section?.items ?? []) {
    if (item.unparsed) ctx.problems.push(`${name}: not a plain string entry: ${item.unparsed}`);
    else if (item.key !== undefined) out.push({ ...item, lang, file: name });
    else out.push(...expandSpread(ctx, item, trail));
  }
  return out;
}

/** Entries brought in by one `...someMessages.bg` spread. */
function expandSpread(ctx, item, trail) {
  const target = ctx.byExport.get(item.spread);
  if (!target || trail.includes(target)) {
    ctx.problems.push(`unresolved spread ${item.spread}.${item.lang}`);
    return [];
  }
  return expand(ctx, target, item.lang, [...trail, target]);
}

/**
 * The file each *Catalog.ts module registers: the one that exports the table in its `registerMessages(table)`. Found by
 * the file name, so a new catalogue needs no entry here; one that registers nothing known is a problem.
 */
function registeredTables({ files, byExport, problems }) {
  const tables = [];
  for (const [name, { src }] of files) {
    if (!name.endsWith('Catalog.ts')) continue;
    const table = byExport.get(/^registerMessages\((\w+)\);/m.exec(src)?.[1]);
    if (table) tables.push(table);
    else problems.push(`${name}: no registerMessages(table) of a table in this folder`);
  }
  return tables;
}

/** Adds the entries of one file to the catalogue: within it later definitions win, over an earlier file they do not. */
function addFile(ctx, entries, name) {
  const own = new Map();
  for (const lang of ['bg', 'en']) {
    for (const e of expand(ctx, name, lang, [name])) {
      const row = own.get(e.key) ?? { key: e.key, bg: null, en: null };
      row[lang] = e;
      own.set(e.key, row);
    }
  }
  for (const [key, row] of own) if (!entries.has(key)) entries.set(key, row);
}

/**
 * The catalogue the app sees with every area loaded: key -> { key, bg, en } where bg and en are the winning entries
 * ({ value, file, start, end, quote }). Later definitions win, like the object spread in messages.ts; a table that loads
 * later (*Catalog.ts) only adds keys, like registerMessages.
 */
export function catalogueFromSources(sources, main = 'messages.ts') {
  const files = parseSources(sources);
  const byExport = new Map();
  for (const [name, f] of files) f.exports.forEach((e) => byExport.set(e, name));
  const problems = [];
  const entries = new Map();
  const ctx = { files, byExport, problems };
  for (const name of [main, ...registeredTables(ctx)]) addFile(ctx, entries, name);
  return { entries, files, problems };
}

/** The catalogue of the message files in a folder. */
export function loadCatalogue(dir, main = 'messages.ts') {
  return catalogueFromSources(readSources(dir), main);
}

/** The literal for a value, in single quotes (prettier picks the final quote style). */
export function formatLiteral(value) {
  const escaped = value
    .replace(/\\/g, '\\\\')
    .replace(/'/g, "\\'")
    .replace(/\n/g, '\\n')
    .replace(/\r/g, '\\r');
  return `'${escaped}'`;
}

/** Source with the given { start, end, text } replacements applied (spans must not overlap). */
export function applyEdits(src, edits) {
  let out = src;
  for (const e of [...edits].sort((a, b) => b.start - a.start)) {
    out = out.slice(0, e.start) + e.text + out.slice(e.end);
  }
  return out;
}
