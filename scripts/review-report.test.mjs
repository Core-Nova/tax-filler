// RA05: the review report schema (docs/engineering/review-report.schema.json) accepts a sample report and rejects
// malformed ones and findings that carry personal-data-looking text. The checker is scripts/review-report.mjs.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { personalData, schema, validate } from './review-report.mjs';

const finding = {
  severity: 'major',
  file: 'services/filing-service/src/main/kotlin/bg/FilingController.kt',
  line: 42,
  ruleId: 'detekt:LongMethod',
  message: 'Method is 140 lines; the limit is 120.',
  suggestedFix: 'Extract the validation block into the service layer.',
  agent: 'kotlin-reviewer',
};
const report = () => ({
  folder: 'services/filing-service',
  date: '2026-12-18',
  summary: {
    text: 'One major finding.',
    counts: { blocker: 0, critical: 0, major: 1, minor: 0, info: 0 },
    agents: ['kotlin-reviewer'],
  },
  findings: [{ ...finding }],
});

test('a sample report is valid and carries no personal data', () => {
  assert.deepEqual(validate(report(), schema), []);
  assert.deepEqual(personalData(report()), []);
});

test('severity outside the five levels is rejected', () => {
  const r = report();
  r.findings[0].severity = 'warning';
  assert.ok(validate(r, schema).length > 0);
  for (const s of ['blocker', 'critical', 'major', 'minor', 'info']) {
    r.findings[0].severity = s;
    assert.deepEqual(validate(r, schema), []);
  }
});

test('a finding without a rule id, or with an unknown field, is rejected', () => {
  const r = report();
  delete r.findings[0].ruleId;
  assert.ok(validate(r, schema).some((e) => e.includes('ruleId')));
  const r2 = report();
  r2.findings[0].snippet = 'x';
  assert.ok(validate(r2, schema).some((e) => e.includes('snippet')));
});

test('a line that is not a non-negative integer is rejected', () => {
  const r = report();
  r.findings[0].line = -1;
  assert.ok(validate(r, schema).length > 0);
  r.findings[0].line = '42';
  assert.ok(validate(r, schema).length > 0);
});

test('an EGN in a finding is detected, a non-checksum number is not', () => {
  const r = report();
  // test-quality: synthetic made-up number that only exists to prove the detector fires
  r.findings[0].message = 'Fixture uses 7523169263 as the taxpayer.';
  assert.deepEqual(personalData(r), ['$.findings[0].message: EGN']);
  r.findings[0].message = 'Fixture uses 1234567890 as an id.';
  assert.deepEqual(personalData(r), []);
});

test('an e-mail outside the test domains is detected, example.test is not', () => {
  const r = report();
  // test-quality: synthetic made-up address that only exists to prove the detector fires
  r.findings[0].suggestedFix = 'Replace ivan.petrov@gmail.com with ivan@example.test.';
  assert.deepEqual(personalData(r), ['$.findings[0].suggestedFix: e-mail']);
  r.findings[0].suggestedFix = 'Use ivan@example.test.';
  assert.deepEqual(personalData(r), []);
});
