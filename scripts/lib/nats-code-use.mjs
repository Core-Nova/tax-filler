// P06a: what each service's own code says it uses on NATS (subjects, streams, durable consumers), read statically from its
// main sources, so scripts/nats-auth.test.mjs can fail when the code uses something its NATS user (made from
// contracts/asyncapi/events.yaml) is not allowed. What is found:
//   - subjects: string literals equal to a contract subject or stream pattern, and references `Object.CONST` to the
//     subject constants of libs/messaging;
//   - streams: references `Object.STREAM` / `Object.streamSpec` to libs/messaging, `STREAM... = 'NAME'` constants and
//     `_env("..._STREAM", "NAME")` defaults (document-service);
//   - durables: string literals equal to any durable the contract names (any service's), `durable: name` in YAML,
//     `ConsumerSettings(<stream>, "name"`, `durable = "name"`, `durable("name")` and `*CONSUMER = 'name'` constants.
// Names built at run time (string templates such as `"${prefix}-user-deleted"`) are not seen; their services' durables
// are still bounded by the server, which refuses anything not in the user's permissions.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { covers } from './nats-auth.mjs';

const MESSAGING = 'libs/messaging/src/main/kotlin';
const SOURCE = /\.(kt|ts|py|ya?ml)$/;
const LITERAL = /"([^"\\\n]*)"|'([^'\\\n]*)'/g;
const DURABLE_FORMS = [
  /^\s*durable:\s*([a-z0-9-]+)\s*$/gm,
  /ConsumerSettings\(\s*[\w.]+\s*,\s*"([a-z0-9-]+)"/g,
  /\bdurable\s*=\s*["']([a-z0-9-]+)["']/g,
  /\bdurable\(\s*"([a-z0-9-]+)"\s*\)/g,
  /\b[A-Z_]*CONSUMER[A-Z_]*\s*=\s*["']([a-z0-9-]+)["']/g,
];
const STREAM_FORMS = [
  /\bSTREAM[A-Z_]*\s*(?::\s*\w+\s*)?=\s*["']([A-Z]+)["']/g,
  /_STREAM["']\s*,\s*["']([A-Z]+)["']/g,
];
/** Files that mirror the whole catalogue (schema version tables) rather than use it; a test compares them to it. */
const MIRRORS = [path.join('docscan', 'schemas', 'events.py')];

/** Users whose main sources are not `services/<user>/src/main`. */
const ROOTS = { bff: 'apps/bff/src', 'document-service': 'services/document-service/src' };

/** The main source folder of a NATS user, or null when it has none. */
export function sourceRoot(rootDir, user) {
  const dir = path.join(rootDir, ROOTS[user] ?? `services/${user}/src/main`);
  return existsSync(dir) ? dir : null;
}

function sourceFiles(dir) {
  return readdirSync(dir, { recursive: true })
    .map(String)
    .filter(
      (f) => SOURCE.test(f) && !f.includes('__pycache__') && !MIRRORS.some((m) => f.endsWith(m)),
    )
    .map((f) => path.join(dir, f));
}

function constantsOf(text, out) {
  let owner = null;
  for (const line of text.split('\n')) {
    const obj = /^\s*(?:internal\s+)?object\s+(\w+)/.exec(line);
    if (obj) owner = obj[1];
    const c = /\bconst val (\w+)\s*=\s*(?:"([^"$]+)"|([A-Z]\w*\.[A-Z_]+))\s*$/.exec(line);
    if (owner && c) out.set(`${owner}.${c[1]}`, c[2] ?? { alias: c[3] });
  }
}

/** `Object.CONST` → value for the string constants of libs/messaging (aliases such as `IdentityEvents.STREAM` resolved). */
export function messagingConstants(rootDir) {
  const out = new Map();
  for (const file of sourceFiles(path.join(rootDir, MESSAGING))) {
    constantsOf(readFileSync(file, 'utf8'), out);
  }
  for (const [key, value] of out) {
    if (typeof value === 'object') out.set(key, out.get(value.alias));
  }
  for (const [key, value] of out) if (typeof value !== 'string') out.delete(key);
  return out;
}

function matchesOf(text, regex) {
  return [...text.matchAll(regex)].map((m) => m[1] ?? m[2]);
}

function referencesIn(text, constants, found) {
  for (const m of text.matchAll(/\b([A-Z]\w*)\.(STREAM|streamSpec|[A-Z][A-Z0-9_]*)\b/g)) {
    const [obj, member] = [m[1], m[2]];
    if (member === 'STREAM' || member === 'streamSpec') {
      const stream = constants.get(`${obj}.STREAM`);
      if (stream) found.streams.add(stream);
      continue;
    }
    const value = constants.get(`${obj}.${member}`);
    if (value && /^[a-z_]+\.[a-z0-9_.>*]+$/.test(value)) found.subjects.add(value);
  }
}

const emptyFound = () => ({ subjects: new Set(), streams: new Set(), durables: new Set() });

/** Adds what one source text uses to `found` (a fresh one when omitted) and returns it. */
export function scanText(text, known, constants, found = emptyFound()) {
  for (const lit of matchesOf(text, LITERAL)) {
    if (known.subjects.has(lit)) found.subjects.add(lit);
    if (known.durables.has(lit)) found.durables.add(lit);
  }
  DURABLE_FORMS.forEach((form) => matchesOf(text, form).forEach((d) => found.durables.add(d)));
  STREAM_FORMS.forEach((form) => matchesOf(text, form).forEach((s) => found.streams.add(s)));
  referencesIn(text, constants, found);
  return found;
}

/** What `user`'s main code uses. `known`: every contract subject and stream pattern, every contract durable. */
export function codeUse(rootDir, user, known, constants) {
  const found = emptyFound();
  const dir = sourceRoot(rootDir, user);
  if (!dir) return found;
  for (const file of sourceFiles(dir))
    scanText(readFileSync(file, 'utf8'), known, constants, found);
  return found;
}

/**
 * Every subject (expanded) and stream pattern of the contract, and every durable any operation names except those named
 * like a service (`notification-service`): such a literal is far more often the service's own name than its consumer.
 */
export function knownNames(doc, uses) {
  const subjects = new Set(Object.values(doc['x-nats'].streams).flat());
  const durables = new Set();
  for (const use of uses.values()) {
    use.sends.forEach((s) => subjects.add(s));
    use.core.forEach((s) => subjects.add(s));
    for (const [key, read] of use.durables) {
      read.subjects.forEach((s) => subjects.add(s));
      const durable = key.slice(key.indexOf('.') + 1);
      if (!uses.has(durable)) durables.add(durable);
    }
    for (const read of use.ordered.values()) read.subjects.forEach((s) => subjects.add(s));
  }
  return { subjects, durables };
}

function readSubjects(use) {
  const reads = [...use.durables.values(), ...use.ordered.values()].flatMap((r) => r.subjects);
  return [...use.core, ...reads];
}

function subjectAllowed(subject, allowed, filters) {
  return (
    allowed.some((p) => covers(p, subject) || covers(subject, p)) ||
    filters.some((w) => covers(w, subject))
  );
}

function durableAllowed(durable, own, replay) {
  return own.has(durable) || (replay && own.has(durable.replace(/-rebuild$/, '')));
}

/**
 * What `found` (the code) uses that `use` (the contract, hence the NATS user) does not allow: a subject outside its
 * sends and reads, a stream it does not use, a durable that is not its own (or, for a replaying user, its rebuild). A
 * subject read through a wildcard filter the code itself names (admin-service: `case.>`) is allowed when that filter is
 * on a stream the user reads.
 */
export function refusals(found, use, { replay = false } = {}) {
  const allowed = [...use.sends, ...readSubjects(use)];
  const filters = [...found.subjects].filter(
    (w) => /[*>]/.test(w) && allowed.some((a) => covers(w, a)),
  );
  const own = new Set([...use.durables.keys()].map((k) => k.slice(k.indexOf('.') + 1)));
  return [
    ...[...found.subjects]
      .filter((s) => !subjectAllowed(s, allowed, filters))
      .map((s) => `subject ${s}`),
    ...[...found.streams].filter((s) => !use.streams.has(s)).map((s) => `stream ${s}`),
    ...[...found.durables]
      .filter((d) => !durableAllowed(d, own, replay))
      .map((d) => `durable ${d}`),
  ];
}
