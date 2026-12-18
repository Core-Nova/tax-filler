// Test-quality check (TP10, skills/design/testing/SKILL.md "Test-quality rules"): scans test sources of all
// languages for sleeps, real clocks, fixtures that look like real personal data and unowned skipped tests.
// Usage: node scripts/test-quality.mjs [--root DIR] [--baseline FILE] [--update-baseline]   (pnpm test:quality)
//
// Rules (a finding is reported per line; comment-only lines are ignored):
//   sleep       Thread.sleep, delay(, TimeUnit.x.sleep (Kotlin); setTimeout inside a Promise, waitForTimeout, sleep(
//               (TS/JS); time.sleep, asyncio.sleep (Python).      Allowed: `test-quality: allow-sleep <reason>`
//   clock       Instant/LocalDate/LocalDateTime/ZonedDateTime/OffsetDateTime.now(), Clock.systemUTC(),
//               System.currentTimeMillis() (Kotlin); Date.now(), new Date() without arguments (TS/JS, unless the file
//               sets up fake timers); datetime.now/utcnow, date.today, time.time (Python, unless the file freezes time).
//               Allowed: `test-quality: allow-clock <reason>`
//   fixture     a 10-digit number that passes the EGN checksum and is not in SYNTHETIC_EGN; an e-mail address whose
//               domain is not in the allowed set; an IBAN that passes the mod-97 check.
//               Allowed: `test-quality: synthetic <reason>` on the line or the line above
//   quarantine  @Disabled, it/test/describe.skip|fixme, xit, xdescribe, pytest.mark.skip|xfail without
//               `quarantine: <owner> <YYYY-MM-DD> <reason>` on the line or within two lines above. Not flagged:
//               conditional skips (platform or infrastructure not available): @DisabledOn*/@EnabledIf*, Assumptions,
//               test.skip(condition, ...), pytest.mark.skipif, pytest.skip(...), pytest.importorskip, or an explicit
//               `test-quality: allow-skip <reason>` marker.
//
// Existing findings are tolerated through scripts/test-quality-baseline.json (counts per rule and file, no line
// numbers, so edits elsewhere in a file do not invalidate it); a count above the baseline fails the run (exit 1).
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

export const RULES = ['sleep', 'clock', 'fixture', 'quarantine'];
export const BASELINE = join('scripts', 'test-quality-baseline.json');

const SKIP_DIRS = new Set([
  'node_modules',
  'build',
  '.gradle',
  '.venv',
  'dist',
  '.git',
  '.claude',
  '.expo',
  '.pytest_cache',
  '.ruff_cache',
  'site-packages',
  'playwright-report',
  'test-results',
  'chaos-results',
  'rollout-results',
  'results',
  '__pycache__',
]);

// Synthetic identities known from the repository (skills/tax-law/bg/identifiers-and-validation); the seeded generator
// in packages/test-data produces others, which are listed in the baseline or carry the `synthetic` marker.
export const SYNTHETIC_EGN = new Set(['8001010008', '7501020018', '7523169263', '0041010005']);

// Domains reserved for tests (RFC 2606 / 6761) plus the project's own; subdomains are allowed too.
export const ALLOWED_EMAIL_DOMAINS = [
  'example.com',
  'example.org',
  'example.net',
  'example.bg',
  'taxfiller.local',
  'taxfiller.localhost',
];
export const ALLOWED_EMAIL_TLDS = ['test', 'invalid', 'example', 'localhost', 'local'];
const REAL_TLDS = new Set(
  'com org net bg eu io co info biz de uk fr it es nl us ru gr ro rs mk tr ch at be pl cz sk hu me app dev ai cloud'.split(
    ' ',
  ),
);

const MARK = {
  sleep: /test-quality:\s*allow-sleep\b/,
  clock: /test-quality:\s*allow-clock\b/,
  fixture: /test-quality:\s*synthetic\b/,
  skip: /test-quality:\s*allow-skip\b/,
  quarantine: /quarantine:\s*\S+\s+\d{4}-\d{2}-\d{2}\s+\S+/,
};

const SLEEP = {
  kotlin: /Thread\.sleep\(|(?<![.\w])delay\(|TimeUnit\.\w+\.sleep\(/,
  js: /new Promise\([^)]*setTimeout|=>\s*setTimeout\(|waitForTimeout\(|(?<![.\w])sleep\(/,
  python: /\btime\.sleep\(|\basyncio\.sleep\(/,
};
const CLOCK = {
  kotlin:
    /\b(?:Instant|LocalDate|LocalDateTime|ZonedDateTime|OffsetDateTime)\.now\(\)|Clock\.systemUTC\(\)|System\.currentTimeMillis\(\)/,
  js: /\bDate\.now\(\)|\bnew Date\(\)/,
  python: /\bdatetime\.(?:now|utcnow)\(|\bdate\.today\(\)|\btime\.time\(\)/,
};
const FAKE_CLOCK_FILE = {
  kotlin: null,
  js: /useFakeTimers|setSystemTime|page\.clock|mockdate|MockDate/,
  python: /freeze_time|freezegun|time_machine|monkeypatch/,
};
const SKIP = {
  kotlin: /@Disabled\b/,
  js: /\b(?:it|test|describe)\.(?:skip|fixme)\b|\bx(?:it|describe)\(/,
  python: /pytest\.mark\.(?:skip|xfail)\b/,
};
// Conditional skips: the first argument of test.skip / test.fixme is not a string, so it is a runtime condition.
const JS_CONDITIONAL_SKIP = /\b(?:it|test|describe)\.(?:skip|fixme)\(\s*(?!['"`)])/;

/** Language of a repository-relative path, or null when it is not a test source. */
export function classify(rel) {
  const p = rel.split(sep).join('/');
  if (/^scripts\/test-quality/.test(p)) return null;
  const segs = p.split('/');
  if (p.endsWith('.kt')) return p.includes('/src/test') ? 'kotlin' : null;
  if (p.endsWith('.py'))
    return segs.includes('tests') || /(^|\/)test_[^/]*\.py$/.test(p) ? 'python' : null;
  if (!/\.(?:ts|tsx|js|mjs|cjs)$/.test(p)) return null;
  const isTest =
    /\.(?:test|spec)\.(?:ts|tsx|js|mjs|cjs)$/.test(p) ||
    segs.some((s) => s === 'test' || s === 'tests' || s === '__tests__') ||
    p.startsWith('packages/e2e/');
  return isTest ? 'js' : null;
}

/** EGN checksum (identifiers-and-validation): weights 2,4,8,5,10,9,7,3,6 over the first nine digits, mod 11, 10 -> 0. */
export function isValidEgn(digits) {
  if (!/^\d{10}$/.test(digits)) return false;
  const month = Number(digits.slice(2, 4)) % 20;
  const day = Number(digits.slice(4, 6));
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const weights = [2, 4, 8, 5, 10, 9, 7, 3, 6];
  const sum = weights.reduce((acc, w, i) => acc + w * Number(digits[i]), 0);
  return (sum % 11) % 10 === Number(digits[9]);
}

/** ISO 13616 mod-97 check of an IBAN written without spaces. */
export function isValidIban(iban) {
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(iban)) return false;
  const moved = iban.slice(4) + iban.slice(0, 4);
  let rest = 0;
  for (const ch of moved) {
    const value = /\d/.test(ch) ? ch : String(ch.charCodeAt(0) - 55);
    for (const digit of value) rest = (rest * 10 + Number(digit)) % 97;
  }
  return rest === 1;
}

/** True when an e-mail domain belongs to the allowed synthetic set. */
export function isAllowedDomain(domain) {
  const d = domain.toLowerCase();
  const tld = d.split('.').pop();
  if (ALLOWED_EMAIL_TLDS.includes(tld)) return true;
  return ALLOWED_EMAIL_DOMAINS.some((allowed) => d === allowed || d.endsWith(`.${allowed}`));
}

function isCommentOnly(line) {
  return /^\s*(?:\/\/|\/\*|\*|#)/.test(line);
}

function marked(lines, index, pattern, above = 1) {
  for (let i = Math.max(0, index - above); i <= index; i += 1)
    if (pattern.test(lines[i])) return true;
  return false;
}

function fixtureFindings(line) {
  const found = [];
  for (const m of line.matchAll(/(?<![\d.])\d{10}(?![\d.])/g)) {
    if (isValidEgn(m[0]) && !SYNTHETIC_EGN.has(m[0])) found.push('egn');
  }
  for (const m of line.matchAll(/[A-Za-z0-9._%+-]+@([A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+)/g)) {
    const tld = m[1].split('.').pop().toLowerCase();
    if ((REAL_TLDS.has(tld) || ALLOWED_EMAIL_TLDS.includes(tld)) && !isAllowedDomain(m[1]))
      found.push('email');
  }
  for (const m of line.matchAll(
    /\b[A-Z]{2}\d{2}(?:[ ]?[A-Z0-9]{4}){2,7}(?:[ ]?[A-Z0-9]{1,3})?\b/g,
  )) {
    if (isValidIban(m[0].replaceAll(' ', ''))) found.push('iban');
  }
  return found;
}

function skipFinding(lines, index, language) {
  const line = lines[index];
  if (!SKIP[language].test(line)) return false;
  if (language === 'js' && JS_CONDITIONAL_SKIP.test(line)) return false;
  if (marked(lines, index, MARK.skip, 2)) return false;
  return !marked(lines, index, MARK.quarantine, 2);
}

function lineFindings(lines, index, language, fakeClock) {
  const line = lines[index];
  const out = [];
  if (SLEEP[language].test(line) && !marked(lines, index, MARK.sleep)) out.push('sleep');
  if (!fakeClock && CLOCK[language].test(line) && !marked(lines, index, MARK.clock))
    out.push('clock');
  if (skipFinding(lines, index, language)) out.push('quarantine');
  if (!marked(lines, index, MARK.fixture))
    for (const kind of fixtureFindings(line)) out.push(`fixture:${kind}`);
  return out;
}

/** Findings of one file: [{ rule, kind, file, line }]. `rel` is the repository-relative path with `/`. */
export function scanText(rel, text) {
  const language = classify(rel);
  if (!language) return [];
  const lines = text.split(/\r?\n/);
  const fakeClock = FAKE_CLOCK_FILE[language]?.test(text) ?? false;
  const findings = [];
  lines.forEach((line, index) => {
    if (isCommentOnly(line)) return;
    for (const hit of lineFindings(lines, index, language, fakeClock)) {
      const [rule, kind] = hit.split(':');
      findings.push({ rule, kind: kind ?? rule, file: rel, line: index + 1 });
    }
  });
  return findings;
}

function walk(root, dir, out) {
  for (const name of readdirSync(dir)) {
    if (SKIP_DIRS.has(name)) continue;
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(root, full, out);
    else out.push(relative(root, full).split(sep).join('/'));
  }
}

/** All findings under root. */
export function scan(root) {
  const files = [];
  walk(root, root, files);
  const findings = [];
  for (const rel of files.sort()) {
    if (classify(rel)) findings.push(...scanText(rel, readFileSync(join(root, rel), 'utf8')));
  }
  return findings;
}

/** Counts per rule and file: { rule: { file: n } }. */
export function countFindings(findings) {
  const counts = Object.fromEntries(RULES.map((r) => [r, {}]));
  for (const f of findings) counts[f.rule][f.file] = (counts[f.rule][f.file] ?? 0) + 1;
  return counts;
}

/** Findings above the baseline (`added`) and baseline entries no longer needed (`stale`). */
export function compare(counts, baseline) {
  const added = [];
  const stale = [];
  for (const rule of RULES) {
    const known = baseline[rule] ?? {};
    for (const [file, n] of Object.entries(counts[rule])) {
      if (n > (known[file] ?? 0)) added.push({ rule, file, count: n, allowed: known[file] ?? 0 });
    }
    for (const [file, n] of Object.entries(known)) {
      if ((counts[rule][file] ?? 0) < n) stale.push({ rule, file });
    }
  }
  return { added, stale };
}

function totals(counts) {
  return Object.fromEntries(
    RULES.map((r) => [r, Object.values(counts[r]).reduce((a, b) => a + b, 0)]),
  );
}

function readBaseline(file) {
  return existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')).counts ?? {}) : {};
}

function parseArgs(argv) {
  const args = {
    root: resolve(dirname(fileURLToPath(import.meta.url)), '..'),
    baseline: null,
    update: false,
  };
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--root') args.root = resolve(argv[++i]);
    else if (argv[i] === '--baseline') args.baseline = resolve(argv[++i]);
    else if (argv[i] === '--update-baseline') args.update = true;
  }
  args.baseline ??= join(args.root, BASELINE);
  return args;
}

export function main(argv = process.argv.slice(2)) {
  const args = parseArgs(argv);
  const counts = countFindings(scan(args.root));
  const sums = totals(counts);
  if (args.update) {
    mkdirSync(dirname(args.baseline), { recursive: true });
    writeFileSync(args.baseline, `${JSON.stringify({ version: 1, counts }, null, 2)}\n`);
    console.log(`test-quality: baseline written (${JSON.stringify(sums)})`);
    return 0;
  }
  const baseline = readBaseline(args.baseline);
  const { added, stale } = compare(counts, baseline);
  const known = totals(Object.fromEntries(RULES.map((r) => [r, baseline[r] ?? {}])));
  for (const rule of RULES)
    console.log(`test-quality: ${rule}: ${sums[rule]} found, ${known[rule]} in baseline`);
  for (const a of added)
    console.error(
      `test-quality: NEW ${a.rule} in ${a.file}: ${a.count} found, ${a.allowed} allowed`,
    );
  if (stale.length > 0)
    console.log(
      `test-quality: ${stale.length} baseline entries can shrink (run with --update-baseline)`,
    );
  if (added.length > 0) {
    console.error(
      'test-quality: fix them or add the marker described in skills/design/testing/SKILL.md',
    );
    return 1;
  }
  return 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  process.exitCode = main();
