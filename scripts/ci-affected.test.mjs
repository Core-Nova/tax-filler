import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';
import { CROSS_LINKS, computeAffected, linkProblems } from './ci-affected.mjs';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..');

const SETTINGS = `include(
    "libs:common",
    "libs:messaging",
    "libs:flags",
    "libs:web",
    "tools:detekt-rules",
    "services:svc-a",
    "services:svc-b",
    "services:svc-c",
    "services:tax-engine",
)`;
const PLUGIN_LIB =
  'plugins { kotlin("jvm") }\ndependencies { "detektPlugins"(project(":tools:detekt-rules")) }\n';
const PLUGIN_SERVICE = `plugins { id("taxfiller.kotlin-library") }
dependencies { "implementation"(project(":libs:common")) }
`;
const service = (...libs) =>
  `plugins { id("taxfiller.spring-service") }\ndependencies {\n${libs.map((l) => `    implementation(project(":libs:${l}"))`).join('\n')}\n}\n`;

/** A small monorepo with the same shapes as the real one: two services on one lib, one on another. */
const TREE = {
  'settings.gradle.kts': SETTINGS,
  'build.gradle.kts': '// root\n',
  'buildSrc/src/main/kotlin/taxfiller.kotlin-library.gradle.kts': PLUGIN_LIB,
  'buildSrc/src/main/kotlin/taxfiller.spring-service.gradle.kts': PLUGIN_SERVICE,
  'libs/common/build.gradle.kts': 'plugins { id("taxfiller.kotlin-library") }\n',
  'libs/messaging/build.gradle.kts': 'plugins { id("taxfiller.kotlin-library") }\n',
  'libs/messaging/src/test/kotlin/MessagingTest.kt': 'val url = "nats://localhost:4222"\n',
  'libs/flags/build.gradle.kts': `plugins { id("taxfiller.kotlin-library") }\ndependencies { api(project(":libs:messaging")) }\n`,
  'libs/web/build.gradle.kts': 'plugins { id("taxfiller.kotlin-library") }\n',
  'tools/detekt-rules/build.gradle.kts': 'plugins { kotlin("jvm") }\n',
  'services/svc-a/build.gradle.kts': service('web'),
  'services/svc-a/src/test/kotlin/DbTest.kt': 'val url = "jdbc:postgresql://localhost:5432/a"\n',
  'services/svc-b/build.gradle.kts': service('web'),
  'services/svc-b/src/main/resources/application.yml': 'nats: nats://localhost:4222\n',
  'services/svc-c/build.gradle.kts': service('flags'),
  'services/tax-engine/build.gradle.kts': service(),
  'services/document-service/pyproject.toml': '[project]\nname = "docscan"\n',
  'services/document-service/tests/conftest.py': 'S3 = "http://localhost:8333"\nPG = "port=5432"\n',
  'services/svc-a/Dockerfile': 'FROM scratch\n',
  'services/document-service/Dockerfile':
    'FROM scratch AS build\nFROM scratch AS worker-bg\nFROM scratch AS runtime\n',
  'apps/bff/Dockerfile': 'FROM scratch\n',
  'pnpm-workspace.yaml': "packages:\n  - 'apps/*'\n  - 'packages/*'\n",
  'package.json': '{"name":"root"}',
  'apps/client/package.json': pkg('@taxfiller/client', ['@taxfiller/test-data'], {
    'budget:startup': 'node budget.mjs',
  }),
  'apps/bff/package.json': pkg('@taxfiller/bff', ['@taxfiller/flags', '@taxfiller/test-data']),
  'apps/bff/test/session.test.ts':
    "const redis = new Redis('redis://:dev-redis@localhost:6379', {});",
  'packages/flags/package.json': pkg('@taxfiller/flags', []),
  'packages/flags/test/text.test.ts': "const url = 'redis://localhost:6379';",
  'packages/test-data/package.json': pkg('@taxfiller/test-data', []),
  'packages/e2e/package.json': JSON.stringify({
    name: '@taxfiller/e2e',
    scripts: { test: 'playwright test', typecheck: 'tsc --noEmit' },
  }),
};

function pkg(name, workspaceDeps, extraScripts = {}) {
  const dependencies = Object.fromEntries(workspaceDeps.map((dep) => [dep, 'workspace:*']));
  return JSON.stringify({
    name,
    scripts: { typecheck: 'tsc --noEmit', test: 'vitest run', ...extraScripts },
    dependencies,
  });
}

const fixtureRoot = mkdtempSync(join(tmpdir(), 'ci-affected-'));
for (const [file, content] of Object.entries(TREE)) {
  mkdirSync(dirname(join(fixtureRoot, file)), { recursive: true });
  writeFileSync(join(fixtureRoot, file), content);
}
after(() => rmSync(fixtureRoot, { recursive: true, force: true }));

const kotlinNames = (result) => result.kotlin.map((p) => p.name).sort();
const tsNames = (result) => result.ts.map((p) => p.name).sort();
const affected = (...files) => computeAffected(fixtureRoot, files);

test('a change in one service builds only that service, with the containers its tests use', () => {
  const result = affected('services/svc-a/src/main/kotlin/A.kt');
  assert.deepEqual(result.kotlin, [
    { name: 'services/svc-a', project: ':services:svc-a', needs: 'postgres' },
  ]);
  assert.deepEqual(result.ts, []);
  assert.deepEqual(result.python, []);
  assert.deepEqual(
    [result.contracts, result.flags, result.scripts, result.docs],
    [false, false, false, false],
  );
});

test('a change in a lib used by two services builds the lib and both services, not the third', () => {
  const result = affected('libs/web/src/main/kotlin/W.kt');
  assert.deepEqual(kotlinNames(result), ['libs/web', 'services/svc-a', 'services/svc-b']);
});

test('a lib used through another lib reaches the services of that lib', () => {
  const result = affected('libs/messaging/src/main/kotlin/M.kt');
  assert.deepEqual(kotlinNames(result), ['libs/flags', 'libs/messaging', 'services/svc-c']);
  assert.equal(result.kotlin.find((p) => p.name === 'libs/messaging').needs, 'nats');
});

test('a buildSrc change builds every Kotlin project and nothing else', () => {
  const result = affected('buildSrc/src/main/kotlin/taxfiller.kotlin-library.gradle.kts');
  assert.equal(result.kotlin.length, 9);
  assert.deepEqual(tsNames(result), []);
  assert.deepEqual(result.python, []);
  const needs = Object.fromEntries(result.kotlin.map((p) => [p.name, p.needs]));
  assert.equal(needs['services/svc-b'], 'nats');
  assert.equal(needs['services/tax-engine'], '');
});

test('the detekt rules project and the detekt config reach every Kotlin project', () => {
  assert.equal(affected('tools/detekt-rules/src/main/kotlin/R.kt').kotlin.length, 9);
  assert.equal(affected('config/detekt/detekt.yml').kotlin.length, 9);
  assert.equal(affected('gradle/libs.versions.toml').kotlin.length, 9);
});

test('a client-only change runs the client alone', () => {
  const result = affected('apps/client/src/app/index.tsx');
  assert.deepEqual(result.ts, [
    { name: '@taxfiller/client', dir: 'apps/client', typecheck: true, test: true, needs: '' },
  ]);
  assert.deepEqual(result.budget, [{ name: '@taxfiller/client', dir: 'apps/client' }]);
  assert.deepEqual(result.kotlin, []);
  assert.equal(result.docs, false);
});

test('a change in packages/flags runs it, its dependent the BFF, the flags check, and the registry readers', () => {
  const result = affected('packages/flags/src/index.ts');
  assert.deepEqual(tsNames(result), ['@taxfiller/bff', '@taxfiller/flags']);
  assert.deepEqual(result.kotlin, []);
});

test('a change in a shared TypeScript package reaches every package that depends on it', () => {
  const result = affected('packages/test-data/src/index.ts');
  assert.deepEqual(tsNames(result), [
    '@taxfiller/bff',
    '@taxfiller/client',
    '@taxfiller/test-data',
  ]);
});

test('MB09: the budget job exists for every selected package with a budget:startup script, and only then', () => {
  assert.deepEqual(affected('apps/bff/src/index.ts').budget, []);
  assert.deepEqual(affected('packages/test-data/src/index.ts').budget, [
    { name: '@taxfiller/client', dir: 'apps/client' },
  ]);
  assert.deepEqual(affected('services/svc-a/src/main/kotlin/A.kt').budget, []);
  assert.equal(affected('pnpm-lock.yaml').budget.length, 1);
});

test('the end-to-end package is type-checked but its Playwright tests are not run in CI', () => {
  const result = affected('packages/e2e/tests/a.spec.ts');
  assert.deepEqual(result.ts, [
    { name: '@taxfiller/e2e', dir: 'packages/e2e', typecheck: true, test: false, needs: '' },
  ]);
});

test('the flag registry runs the flags check, libs/flags and its services, packages/flags and the client', () => {
  const result = affected('flags/registry.yaml');
  assert.equal(result.flags, true);
  assert.deepEqual(kotlinNames(result), ['libs/flags', 'services/svc-c']);
  assert.deepEqual(tsNames(result), ['@taxfiller/bff', '@taxfiller/client', '@taxfiller/flags']);
});

test('a contracts change runs the contract lint, the tax-engine contract test and the client rule pack test', () => {
  const result = affected('contracts/openapi/tax-engine.yaml');
  assert.equal(result.contracts, true);
  assert.deepEqual(kotlinNames(result), ['services/tax-engine']);
  assert.deepEqual(tsNames(result), ['@taxfiller/client']);
  assert.equal(result.docs, false);
});

test('the rule packs of the tax engine also run the client contract test', () => {
  const result = affected(
    'services/tax-engine/src/main/resources/rulepacks/BG/2026/questions.yaml',
  );
  assert.deepEqual(kotlinNames(result), ['services/tax-engine']);
  assert.deepEqual(tsNames(result), ['@taxfiller/client']);
  assert.equal(result.contracts, false);
});

test('a docs-only change runs only the docs check', () => {
  const result = affected('docs/README.md', 'services/svc-a/README.md', 'contracts/README.md');
  assert.deepEqual(result, {
    kotlin: [],
    ts: [],
    budget: [],
    python: [],
    e2e: false,
    images: [],
    deps: false,
    contracts: false,
    flags: false,
    scripts: false,
    shell: false,
    filelint: true,
    semgrep: false,
    docs: true,
    lint: [],
  });
});

test('the root package.json, lock file and lint config reach every TypeScript package', () => {
  for (const file of ['package.json', 'pnpm-lock.yaml', 'eslint.config.mjs', '.prettierrc.json']) {
    assert.equal(affected(file).ts.length, 5, file);
    assert.deepEqual(affected(file).kotlin, [], file);
  }
});

test('document-service is the only Python job and takes its containers from its tests', () => {
  const result = affected('services/document-service/src/docscan/x.py');
  assert.deepEqual(result.python, [
    { name: 'document-service', dir: 'services/document-service', needs: 'postgres s3' },
  ]);
  assert.deepEqual(result.kotlin, []);
});

test('a TypeScript package gets Redis when its tests connect to it, not for an address in a text', () => {
  const bff = affected('apps/bff/package.json').ts.find((p) => p.name === '@taxfiller/bff');
  assert.equal(bff.needs, 'redis');
  const flags = affected('packages/flags/package.json').ts.find(
    (p) => p.name === '@taxfiller/flags',
  );
  assert.equal(flags.needs, '');
  assert.deepEqual(tsNames(affected('docker-compose.yml')), ['@taxfiller/bff']);
});

test('a change to the compose file or infra reruns every project that needs a container', () => {
  const result = affected('docker-compose.yml');
  assert.deepEqual(kotlinNames(result), [
    'libs/flags',
    'libs/messaging',
    'services/svc-a',
    'services/svc-b',
    'services/svc-c',
  ]);
  assert.deepEqual(
    result.python.map((p) => p.name),
    ['document-service'],
  );
});

test('scripts changes run the script tests; the CI script and workflow run everything', () => {
  assert.equal(affected('scripts/check-flags.mjs').scripts, true);
  assert.equal(affected('scripts/check-flags.mjs').flags, true);
  const all = affected('.github/workflows/ci.yml');
  assert.equal(all.kotlin.length, 9);
  assert.equal(all.ts.length, 5);
  assert.equal(all.python.length, 1);
  assert.deepEqual([all.contracts, all.flags, all.scripts, all.docs], [true, true, true, true]);
  assert.equal(affected('scripts/ci-affected.mjs').kotlin.length, 9);
});

test('semgrep runs only when a source file or its configuration changes (CE09)', () => {
  assert.equal(affected('services/svc-a/src/A.kt').semgrep, true);
  assert.equal(affected('apps/bff/src/index.ts').semgrep, true);
  assert.equal(affected('.semgrepignore').semgrep, true);
  assert.equal(affected('config/security/semgrep-baseline.json').semgrep, true);
  assert.equal(affected('scripts/scan-semgrep.mjs').semgrep, true);
  assert.equal(affected('docs/README.md').semgrep, false);
  assert.equal(affected('deploy/k8s/base/app.yaml').semgrep, false);
  assert.equal(affected('.github/workflows/ci.yml').semgrep, true);
});

test('shell lint runs only when a shell script or its rules change (CE07)', () => {
  assert.equal(affected('scripts/vm-check.sh').shell, true);
  assert.equal(affected('infra/postgres/init/01-service-databases.sh').shell, true);
  assert.equal(affected('scripts/shell-baseline.json').shell, true);
  assert.equal(affected('scripts/check-flags.mjs').shell, false);
  assert.equal(affected('docs/README.md').shell, false);
  assert.equal(affected('.github/workflows/ci.yml').shell, true);
});

test('file linters run only when a Dockerfile, YAML, markdown file or their rules change (CE08)', () => {
  assert.equal(affected('services/svc-a/Dockerfile').filelint, true);
  assert.equal(affected('deploy/k8s/base/app.yaml').filelint, true);
  assert.equal(affected('docs/README.md').filelint, true);
  assert.equal(affected('.yamllint.yaml').filelint, true);
  assert.equal(affected('scripts/lint-k8s.mjs').filelint, true);
  assert.equal(affected('scripts/lint-baselines/md.json').filelint, true);
  assert.equal(affected('.hadolint.yaml').filelint, true);
  assert.equal(affected('.kube-linter.yaml').filelint, true);
  assert.equal(affected('.markdownlint-cli2.jsonc').filelint, true);
  assert.equal(affected('.github/workflows/release.yml').filelint, true);
  assert.equal(affected('scripts/vm-lint-tools-install.sh').filelint, true);
  assert.equal(affected('scripts/lint-md.mjs').filelint, true);
  assert.equal(affected('scripts/check-flags.mjs').filelint, false);
  assert.equal(affected('apps/bff/src/index.ts').filelint, false);
});

test('files that no job cares about produce an empty matrix', () => {
  const result = affected('LICENSE');
  assert.deepEqual(result, {
    kotlin: [],
    ts: [],
    budget: [],
    python: [],
    e2e: false,
    images: [],
    deps: false,
    contracts: false,
    flags: false,
    scripts: false,
    shell: false,
    filelint: false,
    semgrep: false,
    docs: false,
    lint: [],
  });
});

test('Windows separators and blank lines are tolerated', () => {
  assert.deepEqual(kotlinNames(affected('services\\svc-a\\src\\A.kt')), ['services/svc-a']);
});

test('the real repository: every cross link still points at a project and a test that names the file', () => {
  assert.ok(CROSS_LINKS.length > 0);
  assert.deepEqual(linkProblems(repoRoot), []);
});

test('the real repository: a change to the BFF contract runs api-types and the client that uses it', () => {
  const result = computeAffected(repoRoot, ['contracts/openapi/bff.yaml']);
  const names = tsNames(result);
  assert.ok(names.includes('@taxfiller/api-types'), 'the generated types are checked');
  assert.ok(names.includes('@taxfiller/client'), 'the client depends on api-types');
});

test('the real repository: a change to any OpenAPI contract runs api-types and the BFF that uses it', () => {
  const result = computeAffected(repoRoot, ['contracts/openapi/work.yaml']);
  const names = tsNames(result);
  assert.ok(names.includes('@taxfiller/api-types'), 'the generated types are checked');
  assert.ok(names.includes('@taxfiller/bff'), 'the BFF depends on api-types');
});

test('the real repository: a service contract change runs the service whose test compares it (AX03)', () => {
  const filing = computeAffected(repoRoot, ['contracts/openapi/filing.yaml']);
  assert.ok(kotlinNames(filing).includes('services/filing-service'));
  const document = computeAffected(repoRoot, ['contracts/openapi/document.yaml']);
  assert.ok(document.python.some((p) => p.name === 'document-service'));
});

test('the real repository: a scanner template in a rule pack runs document-service and tax-engine (CY13)', () => {
  const template = computeAffected(repoRoot, [
    'services/tax-engine/src/main/resources/rulepacks/BG/2026/templates/invoice/standard.yaml',
  ]);
  assert.ok(template.python.some((p) => p.name === 'document-service'));
  assert.ok(
    kotlinNames(template).includes('services/tax-engine'),
    'the templates are in the pack checksum',
  );
  const form = computeAffected(repoRoot, [
    'services/tax-engine/src/main/resources/rulepacks/BG/2026/form.yaml',
  ]);
  assert.ok(!form.python.some((p) => p.name === 'document-service'));
});

test('the real repository: libs/messaging reaches every service that depends on it', () => {
  const result = computeAffected(repoRoot, ['libs/messaging/src/main/kotlin/x.kt']);
  const names = kotlinNames(result);
  assert.ok(names.includes('libs/messaging'));
  assert.ok(names.includes('libs/flags'), 'libs/flags depends on messaging through api()');
  assert.ok(
    names.includes('services/admin-service'),
    'admin-service reaches messaging through libs/flags too',
  );
  assert.ok(names.includes('services/tax-engine'), 'tax-engine publishes its audit outbox (CY07)');
  assert.ok(!names.includes('jurisdictions/bg'), 'adapters never use messaging');
});

test('the real repository: the BG adapter reaches tax-engine, and the BG packs reach the adapter (CY04)', () => {
  const adapter = kotlinNames(
    computeAffected(repoRoot, [
      'jurisdictions/bg/src/main/kotlin/bg/taxfiller/jurisdictions/bg/BgModule.kt',
    ]),
  );
  assert.ok(adapter.includes('jurisdictions/bg'));
  assert.ok(adapter.includes('services/tax-engine'), 'tax-engine loads the adapter (runtimeOnly)');
  // CY11: filing-service checks a case's details with the adapter (runtimeOnly, and its tests use the test fixtures)
  assert.ok(
    adapter.includes('services/filing-service'),
    'filing-service loads the adapter (runtimeOnly)',
  );
  assert.ok(!adapter.includes('services/identity-service'));
  const jurisdictionLib = kotlinNames(
    computeAffected(repoRoot, ['libs/jurisdiction/build.gradle.kts']),
  );
  assert.ok(jurisdictionLib.includes('jurisdictions/bg'));
  const pack = kotlinNames(
    computeAffected(repoRoot, [
      'services/tax-engine/src/main/resources/rulepacks/BG/2026/parameters.yaml',
    ]),
  );
  assert.ok(pack.includes('jurisdictions/bg'), 'the adapter tests read the BG packs');
  assert.ok(pack.includes('services/tax-engine'));
  const details = kotlinNames(
    computeAffected(repoRoot, [
      'services/tax-engine/src/main/resources/rulepacks/BG/2025/details.yaml',
    ]),
  );
  assert.ok(
    details.includes('services/filing-service'),
    'filing-service bundles the details schemas (CY11)',
  );
});

test('the real repository: every service with a Gradle build is covered by a buildSrc change', () => {
  const services = readdirSync(join(repoRoot, 'services')).filter((dir) => {
    try {
      readFileSync(join(repoRoot, 'services', dir, 'build.gradle.kts'));
      return true;
    } catch {
      return false;
    }
  });
  const names = kotlinNames(computeAffected(repoRoot, ['buildSrc/build.gradle.kts']));
  for (const dir of services) assert.ok(names.includes(`services/${dir}`), dir);
});

test('the CI workflow is valid YAML and consumes every key the script prints', () => {
  const workflow = parse(readFileSync(join(repoRoot, '.github', 'workflows', 'ci.yml'), 'utf8'));
  assert.deepEqual(Object.keys(workflow.on).sort(), ['pull_request', 'push', 'workflow_dispatch']);
  const jobs = Object.keys(workflow.jobs);
  for (const job of [
    'changes',
    'kotlin',
    'typescript',
    'python',
    'contracts',
    'flags',
    'scripts',
    'docs',
  ]) {
    assert.ok(jobs.includes(job), `job ${job}`);
  }
  assert.ok(Object.keys(workflow.jobs).includes('budget'), 'job budget');
  const outputs = Object.keys(workflow.jobs.changes.outputs);
  for (const key of Object.keys(computeAffected(repoRoot, [])))
    assert.ok(outputs.includes(key), `output ${key}`);
  for (const [name, job] of Object.entries(workflow.jobs)) {
    if (name !== 'changes')
      assert.deepEqual([name, job.needs].flat().includes('changes'), true, `${name} needs changes`);
  }
});

test('S04: the Playwright job runs for the client, the BFF, the e2e package, a service or the scanner, and for nothing else', () => {
  assert.equal(affected('apps/client/src/a.tsx').e2e, true);
  assert.equal(affected('apps/bff/src/index.ts').e2e, true);
  assert.equal(affected('packages/e2e/tests/a.spec.ts').e2e, true);
  assert.equal(affected('services/svc-a/src/main/kotlin/A.kt').e2e, true);
  assert.equal(affected('services/document-service/src/a.py').e2e, true);
  assert.equal(affected('packages/test-data/src/index.ts').e2e, true, 'through the client and BFF');
  assert.equal(
    affected('libs/web/src/main/kotlin/W.kt').e2e,
    true,
    'through the services using it',
  );
  assert.equal(affected('.github/workflows/ci.yml').e2e, true);
  assert.equal(affected('docs/README.md').e2e, false);
  assert.equal(affected('flags/registry.yaml').e2e, true, 'the client and libs/flags users');
  assert.equal(affected('LICENSE').e2e, false);
  assert.equal(affected('scripts/a.mjs').e2e, false);
});

test('S04: the e2e job needs changes, runs the smoke subset against the stack, uploads the report and always tears down', () => {
  const text = readFileSync(join(repoRoot, '.github', 'workflows', 'ci.yml'), 'utf8');
  const workflow = parse(text);
  const job = workflow.jobs.e2e;
  assert.ok(job, 'job e2e');
  assert.deepEqual([job.needs].flat(), ['changes']);
  assert.equal(job.if, "needs.changes.outputs.e2e == 'true'");
  const steps = job.steps.map((step) => ({ ...step, text: JSON.stringify(step) }));
  const run = (needle) => steps.find((step) => (step.run ?? '').includes(needle));
  assert.ok(run('docker compose up'), 'starts the compose containers');
  assert.ok(run('export:web'), 'builds the web export');
  assert.ok(run('dev-stack'), 'starts the services from the checkout');
  assert.ok(run('playwright install'), 'installs the browser');
  assert.ok(run('e2e smoke') || run('e2e:smoke'), 'runs the smoke subset');
  const upload = steps.find((step) => (step.uses ?? '').startsWith('actions/upload-artifact'));
  assert.ok(upload, 'uploads the Playwright report');
  assert.equal(upload.if, '${{ !cancelled() }}');
  const teardown = steps.at(-1);
  assert.equal(teardown.if, '${{ always() }}', 'the last step always runs');
  assert.ok(teardown.run.includes('docker compose down'), 'tears the containers down');
  assert.ok(!/docker (push|login)/.test(text), 'no registry');
});

test('every job of the CI workflow only needs jobs that exist', () => {
  const workflow = parse(readFileSync(join(repoRoot, '.github', 'workflows', 'ci.yml'), 'utf8'));
  const names = new Set(Object.keys(workflow.jobs));
  for (const [name, job] of Object.entries(workflow.jobs)) {
    for (const need of [job.needs ?? []].flat())
      assert.ok(names.has(need), `${name} needs ${need}`);
  }
});

test('MB09: the budget job is generic, runs the package script and never sets CI to an empty string', () => {
  const text = readFileSync(join(repoRoot, '.github', 'workflows', 'ci.yml'), 'utf8');
  const job = parse(text).jobs.budget;
  assert.equal(job.if, "needs.changes.outputs.budget != '[]'");
  assert.deepEqual(job.strategy.matrix.include, '${{ fromJSON(needs.changes.outputs.budget) }}');
  const steps = JSON.stringify(job.steps);
  assert.ok(steps.includes('budget:startup'), 'runs the budget:startup script');
  assert.ok(steps.includes('budget:hermes'), 'runs the Hermes bundle budget next to it (MB07)');
  assert.ok(steps.includes('setup-node'), 'sets up Node like the other TS jobs');
  assert.ok(!/@taxfiller\/client/.test(JSON.stringify(job)), 'no package named in the job');
  assert.ok(!/CI:\s*['"]{2}/.test(text), 'CI is never set to an empty string');
});

test('MB07: the TypeScript job runs the unused-export check and script tests for any package that has them', () => {
  const text = readFileSync(join(repoRoot, '.github', 'workflows', 'ci.yml'), 'utf8');
  const job = parse(text).jobs.typescript;
  const runs = job.steps.map((step) => step.run ?? '');
  for (const script of ['check:unused-exports', 'test:scripts']) {
    const run = runs.find((r) => r.includes(script));
    assert.ok(run, `a step runs ${script}`);
    assert.ok(run.includes('--if-present'), `${script} only where the package defines it`);
  }
  assert.ok(!/@taxfiller\//.test(JSON.stringify(job)), 'no package named in the job');
});

test('MB07: the budget job builds the web and the Android export, the Android one even when the web budget fails', () => {
  const text = readFileSync(join(repoRoot, '.github', 'workflows', 'ci.yml'), 'utf8');
  const steps = parse(text).jobs.budget.steps;
  const web = steps.findIndex((s) => (s.run ?? '').includes('budget:startup'));
  const hermes = steps.findIndex((s) => (s.run ?? '').includes('budget:hermes'));
  assert.ok(web >= 0 && hermes > web, 'the web budget comes before the Hermes budget');
  assert.equal(steps[hermes].if, '${{ !cancelled() }}');
  const pkg = JSON.parse(
    readFileSync(join(repoRoot, 'apps', 'client', 'package.json'), 'utf8'),
  ).scripts;
  const startup = readFileSync(
    join(repoRoot, 'apps', 'client', 'scripts', 'startup-budget.mjs'),
    'utf8',
  );
  const hermesSource = readFileSync(
    join(repoRoot, 'apps', 'client', 'scripts', 'hermes-budget.mjs'),
    'utf8',
  );
  assert.ok(pkg['budget:startup'] && pkg['budget:hermes'], 'the client defines both budgets');
  assert.ok(
    startup.includes("'web'") && hermesSource.includes("'android'"),
    'one export per platform',
  );
});

test('the CI workflow never deploys and uses no secrets', () => {
  const text = readFileSync(join(repoRoot, '.github', 'workflows', 'ci.yml'), 'utf8');
  assert.ok(!/secrets\./.test(text), 'no secrets.* reference');
  assert.ok(!/(kubectl|argocd|docker push|helm )/.test(text), 'no deploy command');
  const workflow = parse(text);
  assert.deepEqual(workflow.permissions, { contents: 'read' });
});

test('the real repository: libs/pdf reaches the BG adapter and its services, the pack texts reach submission (CY15)', () => {
  const lib = kotlinNames(computeAffected(repoRoot, ['libs/pdf/src/main/kotlin/x.kt']));
  for (const name of [
    'libs/pdf',
    'jurisdictions/bg',
    'services/submission-service',
    'services/tax-engine',
  ]) {
    assert.ok(lib.includes(name), `${name} is reached from libs/pdf`);
  }
  const texts = kotlinNames(
    computeAffected(repoRoot, [
      'services/tax-engine/src/main/resources/rulepacks/BG/2026/messages.yaml',
    ]),
  );
  assert.ok(texts.includes('services/submission-service'), 'submission bundles the messages');
});

const imageNames = (result) => result.images.map((image) => image.name).sort();

test('P03: the images to scan are those of the affected projects, derived from the Dockerfiles', () => {
  assert.deepEqual(imageNames(affected('services/svc-a/src/main/kotlin/A.kt')), ['svc-a']);
  assert.deepEqual(imageNames(affected('services/document-service/src/docscan/x.py')), [
    'document-service',
    'document-worker-bg',
  ]);
  assert.deepEqual(imageNames(affected('packages/flags/src/index.ts')), ['bff']);
  assert.deepEqual(imageNames(affected('libs/web/src/main/kotlin/W.kt')), ['svc-a']);
  assert.deepEqual(imageNames(affected('docs/README.md')), []);
  assert.equal(affected('pnpm-lock.yaml').deps, true);
  assert.equal(affected('services/svc-a/build.gradle.kts').deps, true);
  assert.equal(affected('gradle/libs.versions.toml').deps, true);
  assert.equal(affected('services/svc-a/src/main/kotlin/A.kt').deps, false);
  assert.equal(affected('.github/workflows/ci.yml').deps, true);
  assert.deepEqual(imageNames(affected('.github/workflows/ci.yml')), [
    'bff',
    'document-service',
    'document-worker-bg',
    'svc-a',
  ]);
  const worker = affected('services/document-service/Dockerfile').images.find((i) => i.target);
  assert.deepEqual(worker, {
    name: 'document-worker-bg',
    dockerfile: 'services/document-service/Dockerfile',
    target: 'worker-bg',
  });
});

test('CE10: each lint check with ci "lint" is selected by the file type it checks, and by nothing else', () => {
  assert.deepEqual(affected('contracts/openapi/x.yaml').lint, [
    'contracts',
    'api-types',
    'gateway',
    'authz',
  ]);
  assert.deepEqual(affected('docs/engineering/linting.md').lint, []);
  assert.ok(
    affected('.github/workflows/ci.yml').lint.length >= 10,
    'a workflow change runs all of them',
  );
});

test('TP03: the Kotlin job runs koverVerify through check, writes the XML report, summarises and uploads it, naming no service', () => {
  const text = readFileSync(join(repoRoot, '.github', 'workflows', 'ci.yml'), 'utf8');
  const job = parse(text).jobs.kotlin;
  const runs = job.steps.map((step) => step.run ?? '');
  const gradle = runs.find((r) => r.includes('gradlew'));
  assert.ok(
    gradle.includes(':check') && gradle.includes(':koverXmlReport'),
    'check and the report',
  );
  assert.ok(gradle.includes('--continue'), 'the report is written when the check fails');
  const summary = job.steps.find((step) => (step.run ?? '').includes('coverage-summary.mjs'));
  assert.equal(summary.if, 'always()');
  assert.ok(summary.run.includes('GITHUB_STEP_SUMMARY'));
  const upload = job.steps.find((step) => (step.with?.name ?? '').startsWith('coverage-kotlin'));
  assert.ok(upload.with.path.includes('build/reports/kover'));
  assert.ok(!/services\//.test(JSON.stringify(job)), 'no service named in the job');
  for (const key of ['typescript', 'python']) {
    const steps = JSON.stringify(parse(text).jobs[key].steps);
    assert.ok(steps.includes('coverage-summary.mjs') && steps.includes('upload-artifact'), key);
  }
  const convention = readFileSync(
    join(repoRoot, 'buildSrc', 'src', 'main', 'kotlin', 'taxfiller.kotlin-library.gradle.kts'),
    'utf8',
  );
  assert.ok(convention.includes('org.jetbrains.kotlinx.kover'), 'Kover in the shared convention');
  assert.ok(convention.includes('CoverageMinimums'), 'minimums come from service-types.yaml');
});
