// What an import may change and what it must refuse (scripts/i18n-exchange.mjs).
// The text rules mirror the tests that guard the catalogue:
//   apps/client/test/logic.test.ts   "Bulgarian text is in Cyrillic and has no exclamation marks"
//     (every bg line has a Cyrillic letter and no '!', except 'lang.switch', which names the other language)
//   apps/client/test/catalogue.test.ts   same placeholders in both languages, no empty text,
//     no Cyrillic in English except a short list of keys.
import { placeholdersOf } from './i18n-formats.mjs';

/** Keys whose Bulgarian text has no Cyrillic on purpose (logic.test.ts, catalogue.test.ts LATIN_IN_BG). */
export const LATIN_IN_BG = new Set(['lang.switch']);
/** Keys whose English text holds Cyrillic on purpose (catalogue.test.ts CYRILLIC_IN_EN). */
export const CYRILLIC_IN_EN = new Set([
  'lang.switch',
  'repairedHome.region',
  'repairedHome.municipality',
]);

const CYRILLIC = /\p{Script=Cyrillic}/u;
const MARKUP_OR_CONTROL = /[<>\p{Cc}]/u;

/** Reasons one value may not be written; `lang` is 'bg' or 'en'. */
export function valueProblems(key, lang, value) {
  const problems = [];
  if (value.trim() === '') return ['value is empty'];
  if (MARKUP_OR_CONTROL.test(value))
    problems.push('value contains markup (< >) or a control character');
  if (lang === 'bg' && !LATIN_IN_BG.has(key)) {
    if (!CYRILLIC.test(value)) problems.push('Bulgarian text has no Cyrillic letter');
    if (value.includes('!')) problems.push("Bulgarian text contains '!'");
  }
  if (lang === 'en' && CYRILLIC.test(value) && !CYRILLIC_IN_EN.has(key)) {
    problems.push('English text contains Cyrillic');
  }
  return problems;
}

/** The refusal for placeholders that differ between the English and the Bulgarian text, or null. */
export function placeholderProblem(en, bg) {
  const a = placeholdersOf(en).sort().join(' ');
  const b = placeholdersOf(bg).sort().join(' ');
  return a === b ? null : `placeholders differ: en has [${a}], bg has [${b}]`;
}

/** Refusals and changes for one incoming row against the current catalogue row. */
function checkRow(row, current, allowSource) {
  const enChanged = row.en !== current.en.value;
  const bgChanged = row.bg !== current.bg.value;
  if (!enChanged && !bgChanged) return { problems: [], changes: [] };
  const problems = [];
  if (enChanged && !allowSource)
    problems.push('en text changed; the source is not editable without --allow-source');
  if (row.markup) problems.push('value contains markup');
  if (bgChanged) problems.push(...valueProblems(row.key, 'bg', row.bg));
  if (enChanged && allowSource) problems.push(...valueProblems(row.key, 'en', row.en));
  const holders = placeholderProblem(row.en, row.bg);
  if (holders && problems.length === 0) problems.push(holders);
  const changes = [];
  if (bgChanged)
    changes.push({
      key: row.key,
      lang: 'bg',
      from: current.bg.value,
      to: row.bg,
      entry: current.bg,
    });
  if (enChanged)
    changes.push({
      key: row.key,
      lang: 'en',
      from: current.en.value,
      to: row.en,
      entry: current.en,
    });
  return { problems, changes };
}

/**
 * Checks incoming rows against the catalogue. Returns { changes, refusals }; a non-empty `refusals`
 * means the whole import is refused. Rows equal to the current text are not changes.
 */
export function planImport(catalogue, rows, { allowSource = false } = {}) {
  const refusals = [];
  const changes = [];
  const seen = new Set();
  for (const row of rows) {
    const current = catalogue.entries.get(row.key);
    if (!current?.bg || !current.en)
      refusals.push({ key: row.key || '(no key)', reason: 'unknown key' });
    else if (seen.has(row.key)) refusals.push({ key: row.key, reason: 'key appears twice' });
    else {
      const result = checkRow(row, current, allowSource);
      result.problems.forEach((reason) => refusals.push({ key: row.key, reason }));
      changes.push(...result.changes);
    }
    seen.add(row.key);
  }
  return { changes, refusals };
}

/** Rows of the catalogue for export: { key, file, en, bg }, in catalogue order, optionally filtered. */
export function exportRows(catalogue, { missing = false, only = null } = {}) {
  const rows = [];
  for (const { key, bg, en } of catalogue.entries.values()) {
    if (!bg || !en || (only && !only.has(key))) continue;
    const isMissing = bg.value.trim() === '' || bg.value === en.value;
    if (missing && !isMissing) continue;
    rows.push({ key, file: bg.file, en: en.value, bg: bg.value });
  }
  return rows;
}

/** Keys whose en or bg text differs between an older catalogue and the current one (new keys count). */
export function changedKeys(current, older) {
  const keys = new Set();
  for (const { key, bg, en } of current.entries.values()) {
    const old = older.entries.get(key);
    if (!bg || !en) continue;
    if (!old || old.bg?.value !== bg.value || old.en?.value !== en.value) keys.add(key);
  }
  return keys;
}
