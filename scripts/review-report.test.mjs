// RA05: the review report schema (docs/engineering/review-report.schema.json) accepts a sample report and rejects
// malformed ones and findings that carry personal-data-looking text. The checker below implements the subset of
// JSON Schema the file uses, so no dependency is needed; the personal-data rules reuse scripts/test-quality.mjs.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { isAllowedDomain, isValidEgn } from './test-quality.mjs';

const schema = JSON.parse(
  readFileSync(new URL('../docs/engineering/review-report.schema.json', import.meta.url), 'utf8'),
);

function resolveRef(ref) {
  return ref
    .replace('#/', '')
    .split('/')
    .reduce((node, key) => node[key], schema);
}

function typeOk(type, value) {
  if (type === 'integer') return Number.isInteger(value);
  if (type === 'array') return Array.isArray(value);
  if (type === 'object')
    return value !== null && typeof value === 'object' && !Array.isArray(value);
  return typeof value === type;
}

function checkString(s, node, path, errors) {
  if (node.minLength !== undefined && s.length < node.minLength) errors.push(`${path}: too short`);
  if (node.maxLength !== undefined && s.length > node.maxLength) errors.push(`${path}: too long`);
  if (node.pattern && !new RegExp(node.pattern).test(s)) errors.push(`${path}: pattern`);
}

function checkObject(value, node, path, errors) {
  for (const key of node.required ?? [])
    if (!(key in value)) errors.push(`${path}.${key}: missing`);
  for (const [key, child] of Object.entries(value)) {
    if (node.properties?.[key]) validate(child, node.properties[key], `${path}.${key}`, errors);
    else if (node.additionalProperties === false) errors.push(`${path}.${key}: not allowed`);
  }
}

function validate(value, node, path = '$', errors = []) {
  if (node.$ref) return validate(value, resolveRef(node.$ref), path, errors);
  if (node.enum) {
    if (!node.enum.includes(value)) errors.push(`${path}: not in enum`);
    return errors;
  }
  if (!typeOk(node.type, value)) {
    errors.push(`${path}: expected ${node.type}`);
    return errors;
  }
  if (node.type === 'string') checkString(value, node, path, errors);
  if (node.type === 'integer' && node.minimum !== undefined && value < node.minimum)
    errors.push(`${path}: below minimum`);
  if (node.type === 'object') checkObject(value, node, path, errors);
  if (node.type === 'array') {
    if (node.uniqueItems && new Set(value).size !== value.length)
      errors.push(`${path}: duplicates`);
    value.forEach((item, i) => validate(item, node.items, `${path}[${i}]`, errors));
  }
  return errors;
}

/** Personal-data-looking content in any string of the report: EGN-valid numbers, e-mail outside test domains. */
function personalData(value, path = '$', out = []) {
  if (typeof value === 'string') {
    for (const m of value.matchAll(/(?<![\d.])\d{10}(?![\d.])/g))
      if (isValidEgn(m[0])) out.push(`${path}: EGN`);
    for (const m of value.matchAll(/[A-Za-z0-9._%+-]+@([A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+)/g))
      if (!isAllowedDomain(m[1])) out.push(`${path}: e-mail`);
  } else if (value && typeof value === 'object') {
    for (const [k, v] of Object.entries(value))
      personalData(v, Array.isArray(value) ? `${path}[${k}]` : `${path}.${k}`, out);
  }
  return out;
}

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
