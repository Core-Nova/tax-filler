// Cases the schema snapshots cannot show: the key `__proto__` as `JSON.parse` makes it, and bodies far over the limits.
import { describe, expect, it } from 'vitest';
import { BulkBody, MuteBody, RecordBody } from '../../src/schemas/firm.js';
import { PutDetailsBody } from '../../src/schemas/finish.js';
import { TemplatePreviewBody } from '../../src/schemas/firmTemplates.js';
import { ObligationsBody } from '../../src/schemas/obligations.js';
import { DAY, ID } from './samples.js';

const details = (map: unknown) => PutDetailsBody.safeParse({ details: map });
const context = (map: unknown) =>
  TemplatePreviewBody.safeParse({ kind: 'message', content: {}, context: map });
const answers = (map: unknown) => ObligationsBody.safeParse({ asOf: DAY, answers: map });

describe('the key __proto__', () => {
  it.each([
    ['answers, where no key starts with _', answers, '"yes"', false],
    ['details, a good value', details, '"x"', true],
    ['details, a bad value', details, 'true', false],
    ['context, a good value', context, '"x"', true],
    ['context, a bad value', context, '1', false],
  ])('%s', (_name, check, value, accepted) => {
    const result = check(JSON.parse(`{"__proto__": ${value}}`));
    expect(result.success).toBe(accepted);
    if (accepted) expect(Object.values(result.data ?? {})).toContainEqual({});
  });

  it('is left out of a record and changes no prototype', () => {
    const body: unknown = JSON.parse('{"name": "x", "__proto__": {"admin": true}}');
    const record = RecordBody.parse(body);
    expect(Object.keys(record)).toEqual(['name']);
    expect(Object.getPrototypeOf(record)).toBe(Object.prototype);
  });
});

describe('an instant', () => {
  it.each([
    ['2026-02-28T10:00:00Z', true],
    ['2024-02-29T23:59+0200', true],
    ['2026-02-29T10:00:00Z', false],
    ['20260228XXT10:00:00Z', false],
    ['2026-02-28T10:00:00Z\n', false],
    ['2026-02-28T10:60:00Z', false],
    ['2026-02-28T10:00:00.Z', false],
  ])('%j: %s', (until, accepted) => {
    expect(MuteBody.safeParse({ kind: 'client', sourceId: ID, until }).success).toBe(accepted);
  });
});

describe('a list far over its limit', () => {
  it('is refused before its items are looked at (GHSA-mrhx-c7xc-m3w5)', () => {
    const ids = new Array<number>(500_000).fill(1);
    const result = BulkBody.safeParse({ ids, action: 'done' });
    expect(result.error?.issues).toHaveLength(1);
  });
});
