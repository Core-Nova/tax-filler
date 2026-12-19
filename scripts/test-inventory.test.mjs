import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import {
  classify,
  countTests,
  declaredClasses,
  describeFile,
  integrationClasses,
  inventory,
  projectOf,
  render,
  run,
} from './test-inventory.mjs';

function repo(files) {
  const root = mkdtempSync(join(tmpdir(), 'test-inventory-'));
  for (const [name, content] of Object.entries(files)) {
    mkdirSync(dirname(join(root, name)), { recursive: true });
    writeFileSync(join(root, name), content);
  }
  return root;
}

test('describeFile recognises test files per language and ignores others', () => {
  assert.equal(describeFile('services/a/src/test/kotlin/x/FooTest.kt').language, 'Kotlin');
  assert.equal(describeFile('services/a/src/main/kotlin/x/FooTest.kt'), null);
  assert.equal(describeFile('apps/bff/src/a.test.ts').language, 'TypeScript');
  assert.equal(describeFile('packages/e2e/tests/a.spec.ts').language, 'TypeScript');
  assert.equal(describeFile('packages/e2e/tests/a11y.ts'), null);
  assert.equal(describeFile('scripts/x.test.mjs').language, 'JavaScript');
  assert.equal(describeFile('services/d/tests/test_a.py').language, 'Python');
  assert.equal(describeFile('services/d/src/a.py'), null);
  assert.ok(describeFile('perf/peak.js').k6);
  assert.equal(describeFile('perf/lib/api.js'), null);
});

test('countTests counts declarations per language', () => {
  const kt =
    '@Test\nfun a() {}\n  @ParameterizedTest\nfun b() {}\n// @Test in a comment\nfun c() {}';
  assert.equal(countTests(describeFile('s/src/test/ATest.kt'), kt), 2);
  // test-quality: allow-skip sample source text for the counter, never run: the skip is inside a string
  const ts =
    "describe('x', () => {\n  it('a', () => {});\n  test.skip('b', () => {});\n});\nconst t = latest(1);";
  assert.equal(countTests(describeFile('apps/a/x.test.ts'), ts), 2);
  const py = 'def test_a():\n  pass\nasync def test_b():\n  pass\ndef helper():\n  pass';
  assert.equal(countTests(describeFile('s/tests/test_x.py'), py), 2);
  assert.equal(countTests(describeFile('perf/a.js'), 'export default function () {}'), 1);
  assert.equal(countTests(describeFile('perf/a.js'), 'const x = 1;'), 0);
});

test('classify applies the level rules in order', () => {
  assert.equal(classify('packages/e2e/tests/a11y.spec.ts', ''), 'end-to-end');
  assert.equal(classify('perf/peak.js', ''), 'load');
  assert.equal(classify('apps/client/a/AccessibilityTest.tsx', ''), 'accessibility');
  assert.equal(
    classify('services/a/src/test/ServedContractTest.kt', '@SpringBootTest'),
    'contract',
  );
  assert.equal(classify('services/a/src/test/FooTest.kt', '@Testcontainers'), 'integration');
  assert.equal(classify('services/a/tests/integration/test_x.py', ''), 'integration');
  assert.equal(classify('services/a/src/test/FooTest.kt', 'plain'), 'unit');
  // BFF (TP04d): app.inject with in-memory fakes is unit; sockets and contract checks have their own folders
  const inject = "const app = await buildApp(deps); await app.inject({ method: 'GET', url: '/' });";
  assert.equal(classify('apps/bff/test/home.test.ts', inject), 'unit');
  assert.equal(classify('apps/bff/test/integration/signIn.test.ts', inject), 'integration');
  assert.equal(classify('apps/bff/test/contract/taxpayerContract.test.ts', inject), 'contract');
});

test('projectOf groups services and packages by two folders', () => {
  assert.equal(projectOf('services/a/src/test/FooTest.kt'), 'services/a');
  assert.equal(projectOf('scripts/x.test.mjs'), 'scripts');
  assert.equal(projectOf('perf/peak.js'), 'perf');
});

test('inventory skips build folders and totals per project and language', () => {
  const root = repo({
    'services/a/src/test/kotlin/FooTest.kt': '@Test\nfun a() {}\n@Test\nfun b() {}',
    'services/a/src/test/kotlin/BarIT/BazTest.kt': '@SpringBootTest\n@Test\nfun c() {}',
    'services/a/build/src/test/XTest.kt': '@Test\nfun z() {}',
    'node_modules/p/a.test.ts': "it('x', () => {});",
    'scripts/s.test.mjs': "test('a', () => {});",
  });
  try {
    const rows = inventory(root);
    assert.deepEqual(
      rows.map((r) => [r.project, r.language, r.total, r.counts.unit, r.counts.integration]),
      [
        ['scripts', 'JavaScript', 1, 1, 0],
        ['services/a', 'Kotlin', 3, 2, 1],
      ],
    );
    assert.match(render(rows), /\| Kotlin \| 2 \| 1 \|/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('run writes the document and --check detects a stale one', () => {
  const root = repo({ 'scripts/s.test.mjs': "test('a', () => {});" });
  try {
    assert.equal(run(root, true).ok, false);
    assert.equal(run(root, false).ok, true);
    assert.equal(run(root, true).ok, true);
    writeFileSync(join(root, 'scripts/t.test.mjs'), "test('b', () => {});");
    assert.equal(run(root, true).ok, false);
    assert.match(
      readFileSync(join(root, 'docs/engineering/test-inventory.md'), 'utf8'),
      /Generated by/,
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('declaredClasses reads class names and the types after the colon', () => {
  const source = 'abstract class A(val x: Int) : B(x), C {\n}\nclass D : A(1)\nclass E';
  assert.deepEqual(declaredClasses(source), [
    { name: 'A', supers: ['Int', 'B', 'C'] },
    { name: 'D', supers: ['A'] },
    { name: 'E', supers: [] },
  ]);
});

test('integrationClasses follows extends through several base classes', () => {
  const sources = [
    { source: '@SpringBootTest\nabstract class Base' },
    { source: 'abstract class Mid : Base()' },
    { source: 'class Plain' },
    { source: 'class Other : Plain()' },
  ];
  assert.deepEqual([...integrationClasses(sources)].sort(), ['Base', 'Mid']);
});

test('inventory counts a test that extends a base class with @SpringBootTest as integration', () => {
  const root = repo({
    'services/a/src/test/kotlin/Base.kt': '@SpringBootTest\nabstract class TestBase',
    'services/a/src/test/kotlin/Mid.kt': 'abstract class MidBase : TestBase()',
    'services/a/src/test/kotlin/FooTest.kt': 'class FooTest : MidBase() {\n@Test\nfun a() {}\n}',
    'services/a/src/test/kotlin/BarTest.kt': 'class BarTest : TestBase() {\n@Test\nfun a() {}\n}',
    'services/a/src/test/kotlin/UnitTest.kt': 'class UnitTest {\n@Test\nfun a() {}\n}',
    'services/b/src/test/kotlin/BazTest.kt': 'class BazTest : TestBase() {\n@Test\nfun a() {}\n}',
  });
  try {
    const rows = inventory(root);
    assert.deepEqual(
      rows.map((r) => [r.project, r.counts.unit, r.counts.integration]),
      [
        ['services/a', 1, 2],
        ['services/b', 1, 0],
      ],
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
