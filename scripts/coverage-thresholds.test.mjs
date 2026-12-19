import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { parse } from 'yaml';
import { markdown, summarise, summariseXml } from './coverage-summary.mjs';
import { thresholdsFor } from './lib/coverage-thresholds.mjs';

const TABLE = `
folders:
  apps/x: BFF
  libs/y: library
coverage:
  BFF: { lines: 80, statements: 80, functions: 70, branches: 75 }
`;

test('the minimum of a folder is the one of its type', () => {
  assert.deepEqual(thresholdsFor('apps/x', TABLE), {
    type: 'BFF',
    lines: 80,
    statements: 80,
    functions: 70,
    branches: 75,
  });
});

test('a folder without a type or a type without a minimum is an error', () => {
  assert.throws(() => thresholdsFor('apps/none', TABLE), /has no type/);
  assert.throws(() => thresholdsFor('libs/y', TABLE), /no coverage minimum/);
});

test('every type that has a coverage line is a known type, and every figure is a percentage', () => {
  const table = parse(readFileSync('docs/engineering/service-types.yaml', 'utf8'));
  for (const [type, minimum] of Object.entries(table.coverage)) {
    assert.ok(table.types.includes(type), `${type} is not a type`);
    for (const key of ['lines', 'statements', 'functions', 'branches']) {
      assert.ok(minimum[key] > 0 && minimum[key] <= 100, `${type}.${key} must be 1..100`);
    }
  }
});

test('document-service fail_under equals the minimum of its type (REST service, lines)', () => {
  const table = parse(readFileSync('docs/engineering/service-types.yaml', 'utf8'));
  const type = table.folders['services/document-service'];
  const toml = readFileSync('services/document-service/pyproject.toml', 'utf8');
  const failUnder = Number(/^fail_under\s*=\s*(\d+)/m.exec(toml)?.[1]);
  assert.equal(failUnder, table.coverage[type].lines);
});

test('summarise reads the Vitest and the coverage.py shape', () => {
  const vitest = {
    total: {
      lines: { pct: 90 },
      statements: { pct: 91 },
      functions: { pct: 80 },
      branches: { pct: 70.555 },
    },
  };
  assert.deepEqual(summarise(vitest), {
    lines: 90,
    statements: 91,
    functions: 80,
    branches: 70.555,
  });
  const py = { totals: { percent_covered: 75.5, num_branches: 10, covered_branches: 5 } };
  assert.equal(summarise(py).branches, 50);
  assert.equal(summarise({}), null);
  assert.match(markdown('x', summarise(vitest)), /\| 90% \| 91% \| 80% \| 70\.56% \|/);
});

test('summariseXml reads the report-level counters of a Kover XML', () => {
  const xml = `<report><package><counter type="LINE" missed="50" covered="50"/></package>
<counter type="INSTRUCTION" missed="1" covered="3"/><counter type="BRANCH" missed="25" covered="75"/>
<counter type="LINE" missed="20" covered="80"/></report>`;
  assert.deepEqual(summariseXml(xml), { lines: 80, branches: 75 });
  assert.equal(summariseXml('<report/>'), null);
});
