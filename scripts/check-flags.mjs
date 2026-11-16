// Feature flag registry check (docs/engineering/code-guidelines.md section 4).
// Fails when flags/registry.yaml breaks the schema or when a flag is past its removeBy date.
// Usage: node scripts/check-flags.mjs      (pnpm flags:check)
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';

const KEY = /^[a-z][a-z0-9_]*\.[a-z][a-z0-9_]*$/;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const TYPES = new Set(['boolean', 'variant']);
const FIELDS = ['description', 'owner', 'type', 'default', 'client', 'removeBy', 'variants'];

/** Problems with type, default and variants of one flag. */
function typeProblems(key, flag) {
  if (!TYPES.has(flag.type)) return [`${key}: type must be boolean or variant`];
  if (flag.type === 'boolean') {
    const bad = typeof flag.default !== 'boolean' || flag.variants !== undefined;
    return bad ? [`${key}: a boolean flag has a boolean default and no variants`] : [];
  }
  const variants = flag.variants;
  const listed =
    Array.isArray(variants) && variants.length > 0 && variants.every((v) => typeof v === 'string');
  if (!listed) return [`${key}: a variant flag lists its variants`];
  return variants.includes(flag.default) ? [] : [`${key}: default must be one of the variants`];
}

/** Problems with one flag definition, as messages that start with the key. */
function flagProblems(key, flag) {
  if (!KEY.test(key)) return [`${key}: key must be area.behaviour in lower case`];
  if (typeof flag !== 'object' || flag === null) return [`${key}: definition must be a mapping`];
  const problems = Object.keys(flag)
    .filter((field) => !FIELDS.includes(field))
    .map((field) => `${key}: unknown field ${field}`);
  for (const field of ['description', 'owner']) {
    if (typeof flag[field] !== 'string' || flag[field].trim() === '') {
      problems.push(`${key}: ${field} is required`);
    }
  }
  if (typeof flag.client !== 'boolean') problems.push(`${key}: client must be true or false`);
  if (typeof flag.removeBy !== 'string' || !ISO_DATE.test(flag.removeBy)) {
    problems.push(`${key}: removeBy must be a quoted ISO date (YYYY-MM-DD)`);
  }
  return problems.concat(typeProblems(key, flag));
}

/** Schema problems of a parsed registry document (empty when valid). */
export function schemaProblems(registry) {
  const flags = registry?.flags;
  if (typeof flags !== 'object' || flags === null || Array.isArray(flags)) {
    return ['registry needs a top-level flags mapping'];
  }
  return Object.entries(flags).flatMap(([key, flag]) => flagProblems(key, flag));
}

/** Flags whose removeBy date is before today (a Date; injected so tests control the clock). */
export function expiredFlags(registry, today) {
  const day = today.toISOString().slice(0, 10);
  return Object.entries(registry?.flags ?? {})
    .filter(([, flag]) => typeof flag.removeBy === 'string' && flag.removeBy < day)
    .map(([key, flag]) => `${key}: past its removeBy date ${flag.removeBy}; remove the flag`);
}

/** Reads and checks the registry at path; returns the list of problems. */
export function checkRegistry(path, today = new Date()) {
  const registry = parse(readFileSync(path, 'utf8'));
  const schema = schemaProblems(registry);
  return schema.length > 0 ? schema : expiredFlags(registry, today);
}

const here = dirname(fileURLToPath(import.meta.url));
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const problems = checkRegistry(join(here, '..', 'flags', 'registry.yaml'));
  if (problems.length > 0) {
    console.error(`flags/registry.yaml:\n${problems.map((p) => `  ${p}`).join('\n')}`);
    process.exit(1);
  }
  console.log('flags/registry.yaml ok');
}
