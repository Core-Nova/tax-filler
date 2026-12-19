// Tests of scripts/lib/sarif.mjs (CE10): SARIF 2.1.0 shape, repository-relative paths, merge and conversions.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import {
  mergeSarif,
  relativizeSarif,
  resultsFromEslintJson,
  resultsFromLines,
  sarifLog,
  sarifProblems,
  sarifResult,
  toRepoPath,
  writeSarif,
} from './lib/sarif.mjs';

const ROOT = 'C:\\work\\repo';

test('toRepoPath makes repository-relative paths and refuses anything outside', () => {
  assert.equal(toRepoPath('C:\\work\\repo\\apps\\bff\\a.ts', ROOT), 'apps/bff/a.ts');
  assert.equal(toRepoPath('file:///c:/work/repo/libs/x.kt', ROOT), 'libs/x.kt');
  assert.equal(toRepoPath('/home/dev/repo/a.py', '/home/dev/repo'), 'a.py');
  assert.equal(toRepoPath('./scripts/a.mjs', ROOT), 'scripts/a.mjs');
  assert.equal(toRepoPath('C:\\other\\a.ts', ROOT), null);
  assert.equal(toRepoPath('../outside.ts', ROOT), null);
  assert.equal(toRepoPath('', ROOT), null);
});

test('sarifLog has the 2.1.0 shape and passes the validator', () => {
  const log = sarifLog({
    tool: 'demo',
    results: [
      sarifResult({
        ruleId: 'r1',
        level: 'warning',
        message: 'm',
        file: 'a/b.ts',
        line: 3,
        column: 2,
      }),
    ],
  });
  assert.equal(log.version, '2.1.0');
  assert.equal(log.runs[0].tool.driver.name, 'demo');
  const [result] = log.runs[0].results;
  assert.equal(result.ruleId, 'r1');
  assert.equal(result.level, 'warning');
  assert.equal(result.message.text, 'm');
  const loc = result.locations[0].physicalLocation;
  assert.equal(loc.artifactLocation.uri, 'a/b.ts');
  assert.deepEqual(loc.region, { startLine: 3, startColumn: 2 });
  assert.deepEqual(sarifProblems(log), []);
});

test('a result without a file has no locations; an unknown level becomes error', () => {
  const r = sarifResult({ ruleId: 'x', level: 'fatal', message: 'm' });
  assert.deepEqual(r.locations, []);
  assert.equal(r.level, 'error');
});

test('sarifProblems finds a wrong version, a missing tool name and absolute paths', () => {
  const bad = {
    version: '2.0',
    runs: [
      {
        tool: { driver: {} },
        results: [
          {
            ruleId: 'x',
            level: 'error',
            message: { text: 'm' },
            locations: [{ physicalLocation: { artifactLocation: { uri: 'C:/a/b.ts' } } }],
          },
        ],
      },
    ],
  };
  const problems = sarifProblems(bad).join('\n');
  assert.match(problems, /version/);
  assert.match(problems, /driver\.name/);
  assert.match(problems, /absolute path/);
  assert.deepEqual(sarifProblems({ version: '2.1.0', runs: [] }), ['runs is empty']);
});

test('relativizeSarif rewrites absolute uris and drops locations outside the repository', () => {
  const foreign = {
    version: '2.1.0',
    runs: [
      {
        tool: { driver: { name: 'ruff' } },
        results: [
          {
            ruleId: 'S101',
            level: 'error',
            message: { text: 'assert' },
            locations: [
              {
                physicalLocation: {
                  artifactLocation: { uri: 'file:///C:/work/repo/services/d/a.py' },
                  region: { startLine: 2 },
                },
              },
            ],
          },
          {
            ruleId: 'S102',
            level: 'error',
            message: { text: 'exec' },
            locations: [
              { physicalLocation: { artifactLocation: { uri: 'file:///D:/elsewhere/b.py' } } },
            ],
          },
        ],
      },
    ],
  };
  const out = relativizeSarif(foreign, ROOT);
  assert.equal(
    out.runs[0].results[0].locations[0].physicalLocation.artifactLocation.uri,
    'services/d/a.py',
  );
  assert.deepEqual(out.runs[0].results[1].locations, []);
  assert.deepEqual(sarifProblems(out), []);
  assert.match(JSON.stringify(foreign), /file:\/\/\/C:/, 'the input is not changed');
});

test('mergeSarif joins the results and unites the rules of several runs', () => {
  const a = sarifLog({
    tool: 'detekt',
    results: [sarifResult({ ruleId: 'A', message: 'a', file: 'x.kt' })],
  });
  const b = sarifLog({
    tool: 'detekt',
    results: [
      sarifResult({ ruleId: 'B', message: 'b', file: 'y.kt' }),
      sarifResult({ ruleId: 'A', message: 'a2', file: 'z.kt' }),
    ],
  });
  const merged = mergeSarif([a, b], 'detekt');
  assert.equal(merged.runs.length, 1);
  assert.equal(merged.runs[0].results.length, 3);
  assert.deepEqual(merged.runs[0].tool.driver.rules.map((r) => r.id).sort(), ['A', 'B']);
});

test('resultsFromEslintJson maps severities and relative paths', () => {
  const json = [
    {
      filePath: 'C:\\work\\repo\\apps\\a.ts',
      messages: [
        { ruleId: 'no-var', severity: 2, message: 'x', line: 4, column: 1 },
        { ruleId: null, severity: 1, message: 'parse', line: 1, column: 1 },
      ],
    },
  ];
  const [first, second] = resultsFromEslintJson(json, ROOT);
  assert.equal(first.level, 'error');
  assert.equal(first.locations[0].physicalLocation.artifactLocation.uri, 'apps/a.ts');
  assert.equal(second.level, 'warning');
  assert.equal(second.ruleId, 'eslint.fatal');
});

const isScript = (p) => p === 'scripts/a.mjs';

test('resultsFromLines locates a line only when the path is a real file', () => {
  const results = resultsFromLines(
    'demo',
    ['scripts/a.mjs:12 bad thing', 'and/or prose.', '', 'plain'],
    isScript,
  );
  assert.equal(results.length, 3);
  assert.equal(results[0].locations[0].physicalLocation.region.startLine, 12);
  assert.deepEqual(results[1].locations, []);
  assert.equal(resultsFromLines('demo', ['a', 'b', 'c'], isScript, 2).length, 2);
});

test('writeSarif writes parseable JSON with a final newline', () => {
  const dir = mkdtempSync(join(tmpdir(), 'sarif-'));
  try {
    const file = join(dir, 'deep', 'x.sarif');
    writeSarif(file, sarifLog({ tool: 't', results: [] }));
    const text = readFileSync(file, 'utf8');
    assert.ok(text.endsWith('\n'));
    assert.deepEqual(sarifProblems(JSON.parse(text)), []);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
