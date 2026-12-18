import { describe, expect, it } from 'vitest';
import { formatMoney } from '../src/features/finish/model/money';
import { currencyLabel, formatDecimal, toAnswerValue } from '../src/interview/logic';

function q(type: string, extra: Record<string, unknown> = {}) {
  return { key: 'K', block: 'b', type, text: { bg: 'в', en: 'q' }, ...extra } as never;
}

describe('formatDecimal', () => {
  it('groups thousands and picks the decimal mark by language', () => {
    expect(formatDecimal('1234567.89', 'bg')).toBe('1 234 567,89');
    expect(formatDecimal('1234567.89', 'en')).toBe('1,234,567.89');
    expect(formatDecimal('999', 'en')).toBe('999');
    expect(formatDecimal('1000', 'en')).toBe('1,000');
    expect(formatDecimal('100000', 'bg')).toBe('100 000');
  });
  it('keeps the sign, a trailing mark and the decimals as stored', () => {
    expect(formatDecimal('-1234.50', 'bg')).toBe('-1 234,50');
    expect(formatDecimal('-0.5', 'en')).toBe('-0.5');
    expect(formatDecimal('5.', 'bg')).toBe('5,');
    expect(formatDecimal('5.', 'en')).toBe('5.');
    expect(formatDecimal('1234.12345', 'en')).toBe('1,234.12345');
  });
  it('trims surrounding spaces and leaves anything else untouched', () => {
    expect(formatDecimal('  1234.5 ', 'en')).toBe('1,234.5');
    expect(formatDecimal('12a', 'en')).toBe('12a');
    expect(formatDecimal('', 'en')).toBe('');
    expect(formatDecimal('.5', 'en')).toBe('.5');
    expect(formatDecimal('+5', 'en')).toBe('+5');
    expect(formatDecimal('1234.5x', 'en')).toBe('1234.5x');
    expect(formatDecimal('x1234', 'en')).toBe('x1234');
    expect(formatDecimal('--5', 'en')).toBe('--5');
  });
});

describe('formatMoney and currencyLabel', () => {
  it('writes the unit after a space and names unknown currencies by code', () => {
    expect(formatMoney('1.00', 'USD', 'en')).toBe('1.00 USD');
    expect(formatMoney('', 'EUR', 'en')).toBe(' €');
    expect(formatMoney('1', 'BGN', 'en')).toBe('1 лв.');
    expect(currencyLabel('EUR')).toBe('€');
    expect(currencyLabel('BGN')).toBe('лв');
    expect(currencyLabel('USD')).toBe('USD');
    expect(currencyLabel('')).toBe('');
  });
});

describe('money input parsing', () => {
  const m = q('MONEY');
  it('strips ordinary, no-break and thin spaces anywhere', () => {
    expect(toAnswerValue(m, '1 234,5')).toEqual({ ok: '1234.50' });
    expect(toAnswerValue(m, '1 234')).toEqual({ ok: '1234.00' });
    expect(toAnswerValue(m, ' 1 2 3 ')).toEqual({ ok: '123.00' });
    expect(toAnswerValue(m, '1\t2\n3')).toEqual({ ok: '123.00' });
    expect(toAnswerValue(m, '   ')).toEqual({ error: 'required' });
  });
  it('treats the last mark as the decimal mark and strips every grouping mark', () => {
    expect(toAnswerValue(m, '1.234.567,89')).toEqual({ ok: '1234567.89' });
    expect(toAnswerValue(m, '1,234,567.89')).toEqual({ ok: '1234567.89' });
    expect(toAnswerValue(m, '1.234,5')).toEqual({ ok: '1234.50' });
    expect(toAnswerValue(m, '1,5')).toEqual({ ok: '1.50' });
    expect(toAnswerValue(m, '1,2,3')).toEqual({ error: 'not_a_number' });
  });
  it('keeps the sign only for a non-zero amount and drops leading zeros', () => {
    expect(toAnswerValue(m, '-12,5')).toEqual({ ok: '-12.50' });
    expect(toAnswerValue(m, '-0')).toEqual({ ok: '0.00' });
    expect(toAnswerValue(m, '-0,00')).toEqual({ ok: '0.00' });
    expect(toAnswerValue(m, '-0,01')).toEqual({ ok: '-0.01' });
    expect(toAnswerValue(m, '000')).toEqual({ ok: '0.00' });
    expect(toAnswerValue(m, '0012,5')).toEqual({ ok: '12.50' });
    expect(toAnswerValue(m, '10')).toEqual({ ok: '10.00' });
    expect(toAnswerValue(m, '5.')).toEqual({ ok: '5.00' });
    expect(toAnswerValue(m, '12,05')).toEqual({ ok: '12.05' });
  });
  it('rejects text around the number and more than two decimals', () => {
    expect(toAnswerValue(m, 'x12')).toEqual({ error: 'not_a_number' });
    expect(toAnswerValue(m, '12x')).toEqual({ error: 'not_a_number' });
    expect(toAnswerValue(m, '1-2')).toEqual({ error: 'not_a_number' });
    expect(toAnswerValue(m, '+5')).toEqual({ error: 'not_a_number' });
    expect(toAnswerValue(m, '.5')).toEqual({ error: 'not_a_number' });
    expect(toAnswerValue(m, '-')).toEqual({ error: 'not_a_number' });
    expect(toAnswerValue(m, '1,234')).toEqual({ error: 'too_many_decimals' });
    expect(toAnswerValue(m, '1,20')).toEqual({ ok: '1.20' });
  });
  it('checks bounds inclusively, on the signed amount', () => {
    const b = q('MONEY', { min: 0, max: 100 });
    expect(toAnswerValue(b, '0')).toEqual({ ok: '0.00' });
    expect(toAnswerValue(b, '100')).toEqual({ ok: '100.00' });
    expect(toAnswerValue(b, '100,01')).toEqual({ error: 'too_large' });
    expect(toAnswerValue(b, '-0,01')).toEqual({ error: 'too_small' });
    const neg = q('MONEY', { min: -10 });
    expect(toAnswerValue(neg, '-10')).toEqual({ ok: '-10.00' });
    expect(toAnswerValue(neg, '-10,01')).toEqual({ error: 'too_small' });
    expect(toAnswerValue(neg, '5')).toEqual({ ok: '5.00' });
    expect(toAnswerValue(q('MONEY', { max: -1 }), '-5')).toEqual({ ok: '-5.00' });
    expect(toAnswerValue(q('MONEY', { min: 1 }), '5')).toEqual({ ok: '5.00' });
  });
});

describe('number and percent input parsing', () => {
  it('whole numbers: bounds are inclusive, only digits and a sign', () => {
    const n = q('NUMBER', { min: 0, max: 10 });
    expect(toAnswerValue(n, '0')).toEqual({ ok: 0 });
    expect(toAnswerValue(n, '10')).toEqual({ ok: 10 });
    expect(toAnswerValue(n, '1 0')).toEqual({ ok: 10 });
    expect(toAnswerValue(n, '3.')).toEqual({ error: 'not_a_whole_number' });
    expect(toAnswerValue(n, '3x')).toEqual({ error: 'not_a_number' });
    expect(toAnswerValue(n, '')).toEqual({ error: 'required' });
    expect(toAnswerValue(q('NUMBER'), '-7')).toEqual({ ok: -7 });
    expect(toAnswerValue(q('NUMBER'), '07')).toEqual({ ok: 7 });
    expect(toAnswerValue(q('NUMBER', { min: 5 }), '7')).toEqual({ ok: 7 });
    expect(toAnswerValue(q('NUMBER', { max: 5 }), '3')).toEqual({ ok: 3 });
    expect(toAnswerValue(q('NUMBER', { max: -1 }), '-3')).toEqual({ ok: -3 });
    expect(toAnswerValue(q('NUMBER', { min: -5 }), '-5')).toEqual({ ok: -5 });
  });
  it('percent: whole stays a number, a fraction a trimmed decimal string', () => {
    const p = q('PERCENT', { min: 0, max: 100 });
    expect(toAnswerValue(p, '100')).toEqual({ ok: 100 });
    expect(toAnswerValue(p, '100,5')).toEqual({ error: 'too_large' });
    expect(toAnswerValue(p, '-1')).toEqual({ error: 'too_small' });
    expect(toAnswerValue(p, '0')).toEqual({ ok: 0 });
    expect(toAnswerValue(p, '12,50')).toEqual({ ok: '12.5' });
    expect(toAnswerValue(p, '12,00 %')).toEqual({ ok: 12 });
    expect(toAnswerValue(p, '007')).toEqual({ ok: 7 });
    expect(toAnswerValue(p, '0,25')).toEqual({ ok: '0.25' });
    expect(toAnswerValue(p, '10')).toEqual({ ok: 10 });
    expect(toAnswerValue(p, '5%')).toEqual({ ok: 5 });
    expect(toAnswerValue(p, 'abc')).toEqual({ error: 'not_a_number' });
    expect(toAnswerValue(p, '')).toEqual({ error: 'required' });
    expect(toAnswerValue(q('PERCENT'), '-2,5')).toEqual({ ok: '-2.5' });
    expect(toAnswerValue(q('PERCENT', { min: -5 }), '-5')).toEqual({ ok: -5 });
    expect(toAnswerValue(q('PERCENT', { max: 50 }), '50')).toEqual({ ok: 50 });
    expect(toAnswerValue(q('PERCENT', { min: 1 }), '5')).toEqual({ ok: 5 });
  });
});
