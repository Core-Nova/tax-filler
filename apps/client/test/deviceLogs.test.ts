import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  SCRUB_PATTERNS,
  describeDetail,
  formatLogLine,
  scrubForLog,
} from '../src/diagnostics/deviceLog';

const SRC = join(__dirname, '..', 'src');
const PATTERN_FILE = join(
  __dirname,
  '..',
  '..',
  '..',
  'deploy',
  'platform',
  'monitoring',
  'log-patterns.json',
);

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.tsx?$/.test(name) ? [path] : [];
  });
}

type PatternList = readonly { kind: string; regex: string; replace: string }[];
const pick = (list: PatternList) =>
  list.map(({ kind, regex, replace }) => ({ kind, regex, replace }));

describe('device logs carry no personal data (MB11)', () => {
  it('no source file writes to the console except the scrubbing helper', () => {
    const offenders = sourceFiles(SRC)
      .filter((f) => !f.endsWith(join('diagnostics', 'deviceLog.ts')))
      .filter((f) => /\bconsole\s*\.\s*\w+|\bconsole\s*\[/.test(readFileSync(f, 'utf8')))
      .map((f) => relative(SRC, f));
    expect(offenders).toEqual([]);
  });

  it('uses the same expressions as the server log pipeline', () => {
    const shared = JSON.parse(readFileSync(PATTERN_FILE, 'utf8')) as {
      patterns: { kind: string; regex: string; replace: string }[];
    };
    expect(pick(SCRUB_PATTERNS)).toEqual(pick(shared.patterns));
  });

  it('masks tokens, e-mail, phone, IBAN and personal numbers', () => {
    const jwt = 'eyJhbGciOiJI.eyJzdWIiOiIxMjM0.c2lnbmF0dXJl';
    const out = scrubForLog(
      // test-quality: synthetic the documented example IBAN and a checksum-valid dummy EGN, to prove they are scrubbed
      `t=${jwt} Bearer abcdefgh12345 a.b@example.bg +359 888 123 456 0888123456 BG80BNBG96611020345678 7501020018`,
    );
    for (const secret of [
      jwt,
      'abcdefgh12345',
      'a.b@example.bg',
      '888 123 456',
      '0888123456',
      'BG80BNBG',
      '7501020018',
    ]) {
      expect(out).not.toContain(secret);
    }
    expect(out).toContain('[token]');
    expect(out).toContain('[email]');
  });

  it('says only a number, an error class name, or a scrubbed short text', () => {
    expect(describeDetail(503)).toBe('503');
    expect(describeDetail(new TypeError('value 7501020018 is wrong'))).toBe('TypeError');
    expect(describeDetail({ egn: '7501020018' })).toBe('object');
    expect(describeDetail('x'.repeat(500)).length).toBeLessThan(130);
    expect(formatLogLine('sync.failed', 'for ivan@example.bg')).toBe(
      '[taxfiller] sync.failed: for [email]',
    );
    expect(formatLogLine('Ivan Petrov 7501020018')).toBe('[taxfiller] invalid-event');
  });
});
