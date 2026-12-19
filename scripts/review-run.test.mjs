// RA04, RA06: agent picking by file type, report validation, escalation and the merged markdown of /review.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import {
  REDACTED,
  dismissalsOf,
  loadReports,
  mergeReports,
  notesOf,
  pickAgents,
  renderMarkdown,
  reportErrors,
  reportPath,
} from './review-run.mjs';

const names = (files) => pickAgents(files).agents.map((a) => a.name);

test('a folder with Kotlin and shell picks both agents, in roster order', () => {
  assert.deepEqual(
    names(['services/x/src/main/kotlin/A.kt', 'services/x/build.gradle.kts', 'services/x/run.sh']),
    ['kotlin-linter', 'shell-linter'],
  );
  assert.equal(pickAgents(['a.kt', 'b.sh']).agents[0].files, 1);
});

test('test sources add the test auditor, packs and tax-law skills add the rule-pack reviewer', () => {
  assert.deepEqual(names(['apps/bff/src/a.ts', 'apps/bff/test/a.test.ts']), [
    'typescript-linter',
    'test-auditor',
  ]);
  assert.ok(
    names(['services/tax-engine/src/main/resources/rulepacks/bg/2026/pack.yaml']).includes(
      'rule-pack-reviewer',
    ),
  );
  assert.ok(names(['skills/tax-law/bg/tax-overview/SKILL.md']).includes('rule-pack-reviewer'));
  assert.ok(names(['deploy/k8s/a.yaml', 'docs/a.md', 'Dockerfile']).includes('infra-linter'));
  assert.deepEqual(names(['services/x/src/test/kotlin/AT.kt']), ['kotlin-linter', 'test-auditor']);
});

test('a folder with no reviewable file picks nothing', () => {
  assert.deepEqual(pickAgents(['logo.png', 'data.bin']), { agents: [], reviewable: false });
});

const finding = (over = {}) => ({
  severity: 'major',
  file: 'services/x/src/A.kt',
  line: 10,
  ruleId: 'detekt:LongMethod',
  message: 'Method is too long.',
  suggestedFix: 'Extract a method.',
  agent: 'kotlin-linter',
  ...over,
});
const report = (agent, findings) => ({
  folder: 'services/x',
  date: '2026-12-19',
  summary: {
    text: 'ok',
    counts: { blocker: 0, critical: 0, major: findings.length, minor: 0, info: 0 },
    agents: [agent],
  },
  findings,
});

test('a report with personal-looking data is rejected, or redacted on request', () => {
  const bad = report('kotlin-linter', [
    // test-quality: synthetic made-up address that only exists to prove the detector fires
    finding({ message: 'Fixture uses ivan.petrov@gmail.com.' }),
  ]);
  assert.ok(reportErrors(bad).some((e) => e.includes('e-mail')));
  const dir = mkdtempSync(join(tmpdir(), 'review-run-'));
  try {
    const file = join(dir, 'r.json');
    writeFileSync(file, JSON.stringify(bad));
    const strict = loadReports([file]);
    assert.equal(strict.reports.length, 0);
    assert.ok(strict.problems[0].includes('e-mail'));
    const redacted = loadReports([file], { redactData: true });
    assert.equal(redacted.problems.length, 0);
    assert.equal(redacted.reports[0].findings[0].message, REDACTED);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a schema violation is rejected', () => {
  const bad = report('kotlin-linter', [finding({ severity: 'warning' })]);
  assert.ok(reportErrors(bad).length > 0);
});

test('merge sorts by severity, file and line and recomputes the counts', () => {
  const merged = mergeReports([
    report('kotlin-linter', [finding({ severity: 'minor', line: 3 }), finding({ line: 5 })]),
    report('shell-linter', [
      finding({ severity: 'critical', file: 'services/x/run.sh', agent: 'shell-linter' }),
    ]),
  ]);
  assert.deepEqual(
    merged.findings.map((f) => f.severity),
    ['critical', 'major', 'minor'],
  );
  assert.deepEqual(merged.summary.counts, { blocker: 0, critical: 1, major: 1, minor: 1, info: 0 });
  assert.deepEqual(merged.summary.agents, ['kotlin-linter', 'shell-linter']);
  assert.deepEqual(reportErrors(merged), []);
});

test('an escalated finding replaces the linter finding it refines and has its own heading', () => {
  const linter = report('kotlin-linter', [
    finding({ line: 10 }),
    finding({ line: 99, severity: 'minor' }),
  ]);
  const judge = report('architecture-reviewer', [
    finding({
      severity: 'critical',
      agent: 'architecture-reviewer',
      escalatedFrom: 'kotlin-linter',
      ruleId: 'CG-layers',
      message: 'The controller calls a client directly.',
    }),
  ]);
  const merged = mergeReports([linter, judge], { dismissed: 1 });
  assert.equal(merged.findings.length, 2);
  assert.ok(merged.summary.text.includes('1 escalated'));
  assert.ok(merged.summary.text.includes('1 dismissed'));
  const md = renderMarkdown(merged);
  const escalatedAt = md.indexOf('## Escalated findings');
  assert.ok(escalatedAt > md.indexOf('## Findings'));
  assert.ok(md.slice(escalatedAt).includes('CG-layers'));
  assert.ok(md.slice(escalatedAt).includes('escalated from kotlin-linter'));
  assert.ok(!md.slice(0, escalatedAt).includes('CG-layers'));
});

test('reports for different folders are refused; no reports needs a folder', () => {
  const other = { ...report('shell-linter', []), folder: 'scripts' };
  assert.throws(() => mergeReports([report('kotlin-linter', []), other]), /different folders/);
  assert.throws(() => mergeReports([]), /folder and date/);
  const empty = mergeReports([], { folder: 'assets', date: '2026-12-19' });
  assert.equal(empty.summary.text, 'No reviewable files in assets.');
  assert.deepEqual(reportErrors(empty), []);
});

test('the report path follows docs/reviews/<date>-<folder with dashes>.md', () => {
  assert.equal(
    reportPath('services/filing-service', '2026-12-19'),
    'docs/reviews/2026-12-19-services-filing-service.md',
  );
  assert.equal(reportPath('./scripts/', '2026-12-19'), 'docs/reviews/2026-12-19-scripts.md');
});

test('a "dismissed:" line removes the linter finding and is counted without --dismissed', () => {
  const linter = report('kotlin-linter', [finding({ line: 10 }), finding({ line: 99 })]);
  const judge = report('architecture-reviewer', []);
  judge.summary.text = 'dismissed: detekt:LongMethod at services/x/src/A.kt:99, a wiring method.';
  const merged = mergeReports([linter, judge]);
  assert.deepEqual(
    merged.findings.map((f) => f.line),
    [10],
  );
  assert.ok(merged.summary.text.includes('1 dismissed'));
  assert.ok(mergeReports([linter, judge], { dismissed: 5 }).summary.text.includes('5 dismissed'));
});

test('dismissalsOf reads rule, file and line; notesOf keeps only the skipped-tool sentences, once', () => {
  const a = report('infra-linter', []);
  a.summary.text = 'Docker ran. k8s not run: Linux host is down. Markdown ran.';
  const b = report('test-auditor', []);
  b.summary.text = 'k8s not run: Linux host is down. dismissed: NN-pack-only at a/B.kt:3, a bound';
  assert.deepEqual(dismissalsOf([a, b]), [{ ruleId: 'NN-pack-only', file: 'a/B.kt', line: 3 }]);
  assert.deepEqual(notesOf([a, b]), ['k8s not run: Linux host is down.']);
  assert.ok(mergeReports([a, b]).summary.text.endsWith('k8s not run: Linux host is down.'));
});
