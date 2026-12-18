import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { checkLayers, kotlinTypes } from './check-layers.mjs';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SHARED = 'scripts/lib/dependency-cruiser/client-app.cjs';

const KOTLIN_TYPES = `enum class ServiceType(val label: String) {
    REST_SERVICE("REST service"),
    RULES_ENGINE("rules engine"),
}
`;

const TYPES = `types:
  - REST service
  - rules engine
  - BFF
  - client app
  - library
folders:
  services/a: REST service
  services/b: rules engine
  services/py: REST service
  apps/web: client app
  apps/bff: BFF
  libs/x: library
`;

const ARCH_TEST = (constant) =>
  `class ArchitectureTest { fun t() { assertArchitecture(ServiceType.${constant}, "bg.a") } }\n`;

/** A fake repository whose layered folders are all wired; `overrides` replaces or (with null) removes files. */
function makeRepo(overrides = {}) {
  const root = mkdtempSync(join(tmpdir(), 'layers-'));
  const files = {
    'docs/engineering/service-types.yaml': TYPES,
    'libs/testing/src/main/kotlin/bg/taxfiller/testing/ServiceArchitecture.kt': KOTLIN_TYPES,
    '.github/workflows/ci.yml':
      'run: lint-imports\nrun: pnpm --filter x run --if-present depcruise\n',
    'services/a/build.gradle.kts': '',
    'services/a/src/test/kotlin/A.kt': ARCH_TEST('REST_SERVICE'),
    'services/a/src/test/resources/archunit_store/stored.rules': '',
    'services/b/build.gradle.kts': '',
    'services/b/src/test/kotlin/B.kt': ARCH_TEST('RULES_ENGINE'),
    'services/b/src/test/resources/archunit_store/stored.rules': '',
    'services/py/pyproject.toml':
      '[tool.importlinter]\ntype = "layers"\ntype = "acyclic_siblings"\n',
    [SHARED]: readFileSync(join(REPO, SHARED), 'utf8'),
    'apps/web/.dependency-cruiser.cjs': `module.exports = { extends: '../../${SHARED}' };\n`,
    'apps/web/package.json': JSON.stringify({
      scripts: { depcruise: 'depcruise src --config .dependency-cruiser.cjs' },
    }),
    'apps/bff/.dependency-cruiser.cjs': `module.exports = { forbidden: ${JSON.stringify(
      ['no-circular', 'services-not-from-routes', 'clients-not-from-routes-or-services-upward'].map(
        (name) => ({
          name,
        }),
      ),
    )} };\n`,
    'apps/bff/package.json': JSON.stringify({
      scripts: { depcruise: 'depcruise src --config .dependency-cruiser.cjs' },
    }),
    'libs/x/build.gradle.kts': '',
    ...overrides,
  };
  for (const [path, content] of Object.entries(files)) {
    if (content === null) continue;
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), content);
  }
  return root;
}

function problemsOf(overrides) {
  const root = makeRepo(overrides);
  try {
    return checkLayers(root);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

test('every layered folder of this repository has its layer check wired', () => {
  assert.deepEqual(checkLayers(REPO), []);
});

test('reads the ServiceType labels of libs/testing', () => {
  assert.deepEqual(
    [...kotlinTypes(KOTLIN_TYPES)],
    [
      ['REST service', 'REST_SERVICE'],
      ['rules engine', 'RULES_ENGINE'],
    ],
  );
});

test('a fully wired repository passes, libraries are not checked', () => {
  assert.deepEqual(problemsOf({}), []);
});

test('a Kotlin service asking for another type, or for none, fails', () => {
  assert.deepEqual(problemsOf({ 'services/a/src/test/kotlin/A.kt': ARCH_TEST('RULES_ENGINE') }), [
    'services/a: asks for ServiceType.RULES_ENGINE, its type is "REST service"',
  ]);
  assert.deepEqual(problemsOf({ 'services/b/src/test/kotlin/B.kt': 'class B\n' }), [
    'services/b: no test calls assertArchitecture(ServiceType.RULES_ENGINE, ...)',
  ]);
  assert.deepEqual(
    problemsOf({ 'services/a/src/test/resources/archunit_store/stored.rules': null }),
    ['services/a: no ArchUnit freeze store (src/test/resources/archunit_store)'],
  );
});

test('a Python service needs a layers and an acyclic contract, run by CI', () => {
  assert.deepEqual(
    problemsOf({ 'services/py/pyproject.toml': '[tool.importlinter]\ntype = "layers"\n' }),
    ['services/py: no import-linter contract of type acyclic_siblings'],
  );
  assert.deepEqual(
    problemsOf({ '.github/workflows/ci.yml': 'run: pnpm --filter x run --if-present depcruise\n' }),
    ['services/py: CI does not run lint-imports'],
  );
});

test('a client app must extend the shared rules and use its baseline', () => {
  assert.deepEqual(
    problemsOf({
      'apps/web/.dependency-cruiser.cjs':
        "module.exports = { forbidden: [{ name: 'no-circular' }] };\n",
    }),
    [
      'apps/web: dependency-cruiser rule feature-model-is-a-leaf is missing',
      'apps/web: dependency-cruiser rule feature-api-below-hooks is missing',
      'apps/web: dependency-cruiser rule feature-hooks-below-components is missing',
      'apps/web: dependency-cruiser rule feature-internals-are-private is missing',
      `apps/web: .dependency-cruiser.cjs does not extend ${SHARED}`,
    ],
  );
  assert.deepEqual(problemsOf({ 'apps/web/.dependency-cruiser-known-violations.json': '[]' }), [
    'apps/web: depcruise script ignores the baseline (add --ignore-known)',
  ]);
});

test('a BFF without its config, or a CI that skips depcruise, fails', () => {
  assert.deepEqual(problemsOf({ 'apps/bff/.dependency-cruiser.cjs': null }), [
    'apps/bff: no .dependency-cruiser.cjs',
  ]);
  assert.deepEqual(problemsOf({ '.github/workflows/ci.yml': 'run: lint-imports\n' }), [
    'apps/bff: CI does not run depcruise',
    'apps/web: CI does not run depcruise',
  ]);
});
