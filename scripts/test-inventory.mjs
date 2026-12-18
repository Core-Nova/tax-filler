// Test inventory (skills/design/testing/SKILL.md): counts test cases statically per project, language and level and
// writes docs/engineering/test-inventory.md.
// Usage: node scripts/test-inventory.mjs [--check]      (pnpm test:inventory)
//
// Counting (static, no test is run):
//   Kotlin      @Test, @ParameterizedTest, @RepeatedTest and @TestFactory in src/test*/**/*Test(s).kt
//   TypeScript  it( and test( calls at the start of a line in *.test.ts(x), *.spec.ts(x); Playwright specs in packages/e2e/tests
//   JavaScript  the same calls in *.test.mjs / *.test.js, and one entry per k6 script under perf/ (not perf/lib)
//   Python      def test_ / async def test_ in tests/**/test_*.py
// Level of a file, first rule that matches wins:
//   end-to-end     under packages/e2e
//   load           under perf/ (k6)
//   accessibility  axe, a11y or accessib in the path
//   contract       contract or pact in the path
//   integration    Testcontainers, @SpringBootTest, supertest, a database or broker client in the source, or an
//                  integration folder or name in the path; a Kotlin test class that extends (directly or through
//                  other base classes) a class of the same project's test sources whose file has such a marker
//   unit           everything else (a Fastify `app.inject` test with in-memory fakes is a unit test: no socket, no
//                  database; the BFF puts tests over real sockets in test/integration/ and checks of served answers against
//                  contracts/ in test/contract/, which the path rules above pick up, TP04d)
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

export const LEVELS = ['unit', 'integration', 'contract', 'end-to-end', 'load', 'accessibility'];
export const LANGUAGES = ['Kotlin', 'TypeScript', 'JavaScript', 'Python'];
export const DOC = join('docs', 'engineering', 'test-inventory.md');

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
  'site-packages',
  'playwright-report',
  'test-results',
  'chaos-results',
  'rollout-results',
  'results',
]);

const INTEGRATION_SOURCE =
  /Testcontainers|@SpringBootTest|@DataJdbcTest|@JdbcTest|supertest|testcontainers|PostgreSQLContainer|NatsContainer/;
const KOTLIN_TEST = /^\s*@(?:Test|ParameterizedTest|RepeatedTest|TestFactory)\b/gm;
const JS_TEST = /^\s*(?:it|test)(?:\.(?:only|skip|todo|fails|concurrent))?\s*\(/gm;
const PY_TEST = /^\s*(?:async\s+)?def\s+test_\w*\s*\(/gm;

/** Number of matches of a global regex in text. */
function countMatches(text, regex) {
  return (text.match(regex) ?? []).length;
}

const KOTLIN_CLASS = /\bclass\s+(\w+)((?:(?!\bclass\b)[^{])*)/g;

/** Language and counting regex of a root-relative `/` path, or null when the file is not a test file. */
export function describeFile(path) {
  const name = path.split('/').pop();
  if (/(^|\/)src\/test[^/]*\/.*(Tests?)\.kt$/.test(path))
    return { language: 'Kotlin', regex: KOTLIN_TEST };
  if (/^perf\/(?!lib\/).+\.js$/.test(path)) return { language: 'JavaScript', k6: true };
  if (/\.(?:test|spec)\.tsx?$/.test(name)) return { language: 'TypeScript', regex: JS_TEST };
  if (/\.test\.(?:mjs|js)$/.test(name)) return { language: 'JavaScript', regex: JS_TEST };
  if (/(^|\/)tests?\/.*(?:test_[^/]*|[^/]*_test)\.py$/.test(path))
    return { language: 'Python', regex: PY_TEST };
  return null;
}

/** Project of a root-relative path: the first two folders for apps, libs, packages, services, jurisdictions; else the first. */
export function projectOf(path) {
  const parts = path.split('/');
  const grouped = ['apps', 'libs', 'packages', 'services', 'jurisdictions', 'templates'];
  if (grouped.includes(parts[0]) && parts.length > 2) return `${parts[0]}/${parts[1]}`;
  return parts[0];
}

/** Root-relative `/` path of a Kotlin file below src/test* (test or support class), else false. */
function isKotlinTestSource(path) {
  return /(^|\/)src\/test[^/]*\/.*\.kt$/.test(path);
}

/** Classes declared in a Kotlin source: [{ name, supers }] where supers are the type names after `:` in the header. */
export function declaredClasses(source) {
  return [...source.matchAll(KOTLIN_CLASS)].map((m) => {
    const colon = m[2].indexOf(':');
    const supers = colon < 0 ? [] : (m[2].slice(colon + 1).match(/\b[A-Z]\w*/g) ?? []);
    return { name: m[1], supers };
  });
}

/**
 * Names of the classes of one project that bring up an integration environment: those in a file whose source has an
 * integration marker, and, transitively, those that extend one of them. `sources` is the project's Kotlin test
 * sources as [{ source }].
 */
export function integrationClasses(sources) {
  const classes = sources.flatMap(({ source }) =>
    declaredClasses(source).map((c) => ({ ...c, marked: INTEGRATION_SOURCE.test(source) })),
  );
  const found = new Set(classes.filter((c) => c.marked).map((c) => c.name));
  let grew = true;
  while (grew) {
    grew = false;
    for (const c of classes) {
      if (found.has(c.name) || !c.supers.some((name) => found.has(name))) continue;
      found.add(c.name);
      grew = true;
    }
  }
  return found;
}

/** True when a Kotlin source declares a class that extends one of the integration classes. */
function extendsIntegration(source, integration) {
  return declaredClasses(source).some((c) => c.supers.some((name) => integration.has(name)));
}

/**
 * Level of a test file from its path and source, by the rules in the header of this script. `integration` is the set
 * of integration base classes of the file's project (see integrationClasses); it may be left out.
 */
export function classify(path, source, integration = new Set()) {
  if (path.startsWith('packages/e2e/')) return 'end-to-end';
  if (path.startsWith('perf/')) return 'load';
  if (/axe|a11y|accessib/i.test(path)) return 'accessibility';
  if (/contract|pact/i.test(path)) return 'contract';
  if (/integration/i.test(path) || INTEGRATION_SOURCE.test(source)) return 'integration';
  if (path.endsWith('.kt') && extendsIntegration(source, integration)) return 'integration';
  return 'unit';
}

/** Number of test cases of one file; a k6 script counts as one. */
export function countTests(info, source) {
  if (info.k6) return /export\s+(?:default|function)/.test(source) ? 1 : 0;
  return countMatches(source, info.regex);
}

/** Collects root-relative `/` paths of all files below dir that describeFile accepts. */
function collectFiles(root, dir, found, kotlin = []) {
  for (const entry of readdirSync(dir).sort()) {
    if (SKIP_DIRS.has(entry)) continue;
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) collectFiles(root, full, found, kotlin);
    else {
      const rel = relative(root, full).split(sep).join('/');
      if (describeFile(rel)) found.push(rel);
      if (isKotlinTestSource(rel)) kotlin.push(rel);
    }
  }
}

/** Integration base classes per project: Map of project to the Set from integrationClasses. */
function integrationByProject(root, kotlinFiles) {
  const byProject = new Map();
  for (const path of kotlinFiles) {
    const project = projectOf(path);
    if (!byProject.has(project)) byProject.set(project, []);
    byProject.get(project).push({ source: readFileSync(join(root, path), 'utf8') });
  }
  return new Map(
    [...byProject].map(([project, sources]) => [project, integrationClasses(sources)]),
  );
}

/** Inventory of a repository: rows of { project, language, counts per level, total }, sorted. */
export function inventory(root) {
  const files = [];
  const kotlinFiles = [];
  collectFiles(root, root, files, kotlinFiles);
  const bases = integrationByProject(root, kotlinFiles);
  const rows = new Map();
  for (const path of files) {
    const info = describeFile(path);
    const source = readFileSync(join(root, path), 'utf8');
    const n = countTests(info, source);
    if (n === 0) continue;
    const key = `${projectOf(path)}\u0000${info.language}`;
    if (!rows.has(key)) {
      const counts = Object.fromEntries(LEVELS.map((l) => [l, 0]));
      rows.set(key, { project: projectOf(path), language: info.language, counts, total: 0 });
    }
    const row = rows.get(key);
    row.counts[classify(path, source, bases.get(projectOf(path)))] += n;
    row.total += n;
  }
  return [...rows.values()].sort(
    (a, b) => a.project.localeCompare(b.project) || a.language.localeCompare(b.language),
  );
}

/** One markdown table line from cells. */
function line(cells) {
  return `| ${cells.join(' | ')} |`;
}

/** Markdown table of rows with a totals line. */
function table(rows, firstHeader) {
  const out = [
    line([firstHeader, ...LEVELS, 'total']),
    line(['---', ...LEVELS.map(() => '---:'), '---:']),
  ];
  const sums = Object.fromEntries(LEVELS.map((l) => [l, 0]));
  let all = 0;
  for (const row of rows) {
    out.push(line([row.label, ...LEVELS.map((l) => row.counts[l]), row.total]));
    for (const l of LEVELS) sums[l] += row.counts[l];
    all += row.total;
  }
  out.push(line(['**total**', ...LEVELS.map((l) => `**${sums[l]}**`), `**${all}**`]));
  return out;
}

/** Rows of the per-language summary, one per language that has tests. */
function languageRows(rows) {
  return LANGUAGES.filter((language) => rows.some((r) => r.language === language)).map(
    (language) => {
      const counts = Object.fromEntries(LEVELS.map((l) => [l, 0]));
      let total = 0;
      for (const r of rows.filter((x) => x.language === language)) {
        for (const l of LEVELS) counts[l] += r.counts[l];
        total += r.total;
      }
      return { label: language, counts, total };
    },
  );
}

/** The generated document for the given inventory rows. */
export function render(rows) {
  const perProject = rows.map((r) => ({ ...r, label: `${r.project} (${r.language})` }));
  return [
    '# Test inventory',
    '',
    'Generated by `scripts/test-inventory.mjs`; do not edit by hand. Regenerate with `pnpm test:inventory`;',
    '`pnpm test:inventory -- --check` fails when this file is stale. Counts are static (test declarations found',
    'in the source, nothing is run); a parameterised test counts once. Levels follow the rules in the header of the',
    'script: end-to-end is `packages/e2e`, load is a k6 script under `perf/` (one per script), accessibility and',
    'contract come from the file path, integration from Testcontainers, `@SpringBootTest`, supertest, an',
    '`integration` path or a Kotlin base class of the same project that has such a marker, and the rest is unit. See [testing](../../skills/design/testing/SKILL.md) for what each level is for.',
    '',
    '## Per language',
    '',
    ...table(languageRows(rows), 'Language'),
    '',
    '## Per project and language',
    '',
    ...table(perProject, 'Project'),
    '',
  ].join('\n');
}

/** Generates (or checks) the document under root; returns { ok, message }. */
export function run(root, check) {
  const text = render(inventory(root));
  const target = join(root, DOC);
  if (check) {
    const current = existsSync(target) ? readFileSync(target, 'utf8') : '';
    if (current === text) return { ok: true, message: `${DOC} is up to date` };
    return { ok: false, message: `${DOC} is stale; run pnpm test:inventory` };
  }
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, text);
  return { ok: true, message: `wrote ${DOC}` };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  const result = run(root, process.argv.includes('--check'));
  console.log(result.message);
  if (!result.ok) process.exit(1);
}
