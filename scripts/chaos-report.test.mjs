import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { alertColumn, parseResult, report, tableRow, TARGETS, verdictOf } from './chaos-report.mjs';

const PASSING = [
  'drill=pod',
  'namespace=taxfiller-prod',
  'started_utc=2026-12-20T10:00:00Z',
  'recovery_seconds=12.4',
  'target_seconds=90',
  'alert_expected=TaxfillerServiceDown (taxfiller-prod)',
  'alert_seen=none (outage shorter)',
  'alert_resolved=yes',
  'failed_checks=none',
  'verdict=PASS',
].join('\n');

test('parseResult splits on the first = and ignores noise', () => {
  assert.deepEqual(parseResult('a=1\r\n\nnoise\nb=x=y\n=bad\n'), { a: '1', b: 'x=y' });
});

test('verdictOf passes within the target and without failed checks', () => {
  assert.equal(verdictOf(parseResult(PASSING)), 'PASS');
});

test('verdictOf fails over the target, on failed checks and on missing numbers', () => {
  const base = parseResult(PASSING);
  assert.equal(verdictOf({ ...base, recovery_seconds: '90.1' }), 'FAIL');
  assert.equal(verdictOf({ ...base, failed_checks: '3 requests failed' }), 'FAIL');
  assert.equal(verdictOf({ ...base, recovery_seconds: '0.0' }), 'FAIL');
  assert.equal(verdictOf({ drill: 'db' }), 'FAIL');
});

test('verdictOf falls back to the default target of the drill', () => {
  assert.equal(verdictOf({ drill: 'db', recovery_seconds: '119', failed_checks: 'none' }), 'PASS');
  assert.equal(verdictOf({ drill: 'db', recovery_seconds: '121', failed_checks: 'none' }), 'FAIL');
  assert.deepEqual(Object.keys(TARGETS).sort(), ['db', 'nats', 'pod']);
});

test('alertColumn reports a skipped check, a resolved alert and an open one', () => {
  assert.equal(
    alertColumn({ alert_check: 'monitoring not installed, alert check skipped' }),
    'monitoring not installed, alert check skipped',
  );
  assert.match(alertColumn(parseResult(PASSING)), /^TaxfillerServiceDown: none.*, resolved$/);
  assert.match(
    alertColumn({ alert_expected: 'X (ns)', alert_seen: ' X:firing', alert_resolved: 'no' }),
    /NOT resolved$/,
  );
  assert.equal(alertColumn({}), 'n/a');
});

test('tableRow writes one markdown row and keeps pipes out of cells', () => {
  const row = tableRow(parseResult(PASSING));
  assert.equal(
    row,
    '| 2026-12-20 | pod | taxfiller-prod | 12.4 s | 90 s | TaxfillerServiceDown: none (outage shorter), resolved | PASS |',
  );
  assert.equal(tableRow({ alert_check: 'a|b' }).includes('a/b'), true);
});

test('report lists the files of a folder in name order, or says there are none', () => {
  const dir = mkdtempSync(join(tmpdir(), 'chaos-report-'));
  try {
    assert.equal(report(join(dir, 'missing')).startsWith('no drill results yet'), true);
    assert.equal(report(dir), 'no drill results yet');
    writeFileSync(join(dir, '20261220T100000Z-pod-taxfiller.txt'), PASSING);
    writeFileSync(join(dir, 'ignored.log'), 'drill=db');
    const lines = report(dir).split('\n');
    assert.equal(lines.length, 3);
    assert.match(lines[0], /^\| Date \(UTC\)/);
    assert.match(lines[2], /PASS \|$/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
