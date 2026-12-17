import {
  describe as describeQuickTaps,
  it as itQuickTaps,
  expect as expectQuickTaps,
} from 'vitest';
import { toggleMulti as toggleForQuickTaps } from '../src/interview/logic';

describeQuickTaps('multi-choice quick taps', () => {
  itQuickTaps('applying toggles one after another to the latest selection keeps every tap', () => {
    const q = {
      key: 'S1',
      block: 'situation',
      type: 'MULTI',
      text: { bg: 'в', en: 'q' },
      options: [
        { value: 'employed', label: { bg: 'а', en: 'a' } },
        { value: 'freelance', label: { bg: 'б', en: 'b' } },
        { value: 'none', label: { bg: 'в', en: 'c' }, exclusive: true },
      ],
    } as never;
    // the renderer applies each tap with a functional update, i.e. a fold over the taps
    const after = ['employed', 'freelance'].reduce<string[]>(
      (s, v) => toggleForQuickTaps(q, s, v),
      [],
    );
    expectQuickTaps(after).toEqual(['employed', 'freelance']);
    expectQuickTaps(toggleForQuickTaps(q, after, 'none')).toEqual(['none']);
  });
});

import { describe, expect, it } from 'vitest';
import { Api, ApiError } from '../src/api/client';
import { COUNTRIES, searchCountries } from '../src/interview/countries';
import {
  currencyLabel,
  fromStoredValue,
  isSupportedSchema,
  localText,
  progressPercent,
  rendererFor,
  toAnswerValue,
  toggleMulti,
} from '../src/interview/logic';
import type { Question } from '../src/interview/types';

const q = (type: string, extra: Partial<Question> = {}): Question => ({
  key: 'K',
  block: 'b',
  type,
  text: { bg: 'в', en: 'q' },
  ...extra,
});

describe('rendererFor', () => {
  it('maps every known type', () => {
    expect(rendererFor('SINGLE')).toBe('single');
    expect(rendererFor('MULTI')).toBe('multi');
    expect(rendererFor('MONEY')).toBe('money');
    expect(rendererFor('NUMBER')).toBe('number');
    expect(rendererFor('PERCENT')).toBe('percent');
    expect(rendererFor('DATE')).toBe('date');
    expect(rendererFor('COUNTRY')).toBe('country');
    expect(rendererFor('TEXT')).toBe('text');
  });
  it('falls back to text for unknown types, including prototype names', () => {
    expect(rendererFor('FIELD_GROUP')).toBe('text');
    expect(rendererFor('')).toBe('text');
    expect(rendererFor('constructor')).toBe('text');
  });
});

describe('toAnswerValue MONEY', () => {
  const m = q('MONEY', { min: 0, max: 1000000 });
  it('normalises spaces, comma and short decimals', () => {
    expect(toAnswerValue(m, '1 234,50')).toEqual({ ok: '1234.50' });
    expect(toAnswerValue(m, '1234.5')).toEqual({ ok: '1234.50' });
    expect(toAnswerValue(m, '1234')).toEqual({ ok: '1234.00' });
    expect(toAnswerValue(m, '0,5')).toEqual({ ok: '0.50' });
    expect(toAnswerValue(m, '007')).toEqual({ ok: '7.00' });
    expect(toAnswerValue(m, '12,345.50')).toEqual({ ok: '12345.50' });
    expect(toAnswerValue(m, '12.345,50')).toEqual({ ok: '12345.50' });
    expect(toAnswerValue(m, '987,654.3')).toEqual({ ok: '987654.30' });
    expect(toAnswerValue(m, '1 000')).toEqual({ ok: '1000.00' });
  });
  it('rejects letters, empty input and too many decimals', () => {
    expect(toAnswerValue(m, '12a')).toEqual({ error: 'not_a_number' });
    expect(toAnswerValue(m, 'abc')).toEqual({ error: 'not_a_number' });
    expect(toAnswerValue(m, '')).toEqual({ error: 'required' });
    expect(toAnswerValue(m, '1,234')).toEqual({ error: 'too_many_decimals' });
    expect(toAnswerValue(m, '1.2.3')).toEqual({ error: 'not_a_number' });
  });
  it('checks bounds', () => {
    expect(toAnswerValue(m, '-1')).toEqual({ error: 'too_small' });
    expect(toAnswerValue(m, '2000000')).toEqual({ error: 'too_large' });
    expect(toAnswerValue(q('MONEY'), '-5')).toEqual({ ok: '-5.00' });
  });
});

describe('toAnswerValue NUMBER and PERCENT', () => {
  it('NUMBER is an integer', () => {
    const n = q('NUMBER', { min: 0, max: 10 });
    expect(toAnswerValue(n, ' 3 ')).toEqual({ ok: 3 });
    expect(toAnswerValue(n, '3,5')).toEqual({ error: 'not_a_whole_number' });
    expect(toAnswerValue(n, 'x')).toEqual({ error: 'not_a_number' });
    expect(toAnswerValue(n, '11')).toEqual({ error: 'too_large' });
    expect(toAnswerValue(n, '-1')).toEqual({ error: 'too_small' });
  });
  it('PERCENT is an integer when whole and a decimal string otherwise', () => {
    const p = q('PERCENT', { min: 0, max: 100 });
    expect(toAnswerValue(p, '15')).toEqual({ ok: 15 });
    expect(toAnswerValue(p, '15 %')).toEqual({ ok: 15 });
    expect(toAnswerValue(p, '12,5')).toEqual({ ok: '12.5' });
    expect(toAnswerValue(p, '12.50')).toEqual({ ok: '12.5' });
    expect(toAnswerValue(p, '101')).toEqual({ error: 'too_large' });
    expect(toAnswerValue(p, 'ab')).toEqual({ error: 'not_a_number' });
  });
});

describe('toAnswerValue DATE', () => {
  const d = q('DATE');
  it('pads and joins the parts', () => {
    expect(toAnswerValue(d, { day: '5', month: '3', year: '2026' })).toEqual({ ok: '2026-03-05' });
    expect(toAnswerValue(d, { day: '31', month: '12', year: '2026' })).toEqual({
      ok: '2026-12-31',
    });
  });
  it('rejects impossible dates', () => {
    expect(toAnswerValue(d, { day: '31', month: '4', year: '2026' })).toEqual({
      error: 'not_a_date',
    });
    expect(toAnswerValue(d, { day: '29', month: '2', year: '2026' })).toEqual({
      error: 'not_a_date',
    });
    expect(toAnswerValue(d, { day: '29', month: '2', year: '2028' })).toEqual({ ok: '2028-02-29' });
    expect(toAnswerValue(d, { day: '1', month: '13', year: '2026' })).toEqual({
      error: 'not_a_date',
    });
    expect(toAnswerValue(d, { day: '1', month: '1', year: '26' })).toEqual({ error: 'not_a_date' });
    expect(toAnswerValue(d, { day: '', month: '', year: '' })).toEqual({ error: 'required' });
  });
});

describe('toAnswerValue TEXT, COUNTRY, choices and fallback', () => {
  it('TEXT is trimmed and length-checked', () => {
    expect(toAnswerValue(q('TEXT'), '  hello ')).toEqual({ ok: 'hello' });
    expect(toAnswerValue(q('TEXT'), '   ')).toEqual({ error: 'required' });
    expect(toAnswerValue(q('TEXT', { maxLength: 3 }), 'abcd')).toEqual({ error: 'too_long' });
    expect(toAnswerValue(q('TEXT'), 'x'.repeat(501))).toEqual({ error: 'too_long' });
  });
  it('an unknown type sends the trimmed raw string', () => {
    expect(toAnswerValue(q('FIELD_GROUP'), ' raw ')).toEqual({ ok: 'raw' });
  });
  it('COUNTRY is two uppercase letters', () => {
    expect(toAnswerValue(q('COUNTRY'), ' de ')).toEqual({ ok: 'DE' });
    expect(toAnswerValue(q('COUNTRY'), 'Germany')).toEqual({ error: 'not_a_country' });
    expect(toAnswerValue(q('COUNTRY'), '')).toEqual({ error: 'required' });
  });
  it('SINGLE and MULTI require a pick', () => {
    expect(toAnswerValue(q('SINGLE'), 'yes')).toEqual({ ok: 'yes' });
    expect(toAnswerValue(q('SINGLE'), '')).toEqual({ error: 'required' });
    expect(toAnswerValue(q('MULTI'), ['a', 'b'])).toEqual({ ok: ['a', 'b'] });
    expect(toAnswerValue(q('MULTI'), [])).toEqual({ error: 'required' });
  });
});

describe('fromStoredValue', () => {
  it('gives the initial input per type', () => {
    expect(fromStoredValue(q('NUMBER'), 4, 'en')).toBe('4');
    expect(fromStoredValue(q('SINGLE'), 'yes', 'en')).toBe('yes');
    expect(fromStoredValue(q('MULTI'), ['a'], 'en')).toEqual(['a']);
    expect(fromStoredValue(q('MULTI'), null, 'en')).toEqual([]);
    // a question that became multi choice (F1 in pack 2026.0.10) shows its old single answer as picked
    expect(fromStoredValue(q('MULTI'), 'civil', 'en')).toEqual(['civil']);
    expect(fromStoredValue(q('MULTI'), '', 'en')).toEqual([]);
    expect(fromStoredValue(q('DATE'), '2026-03-05', 'bg')).toEqual({
      day: '05',
      month: '03',
      year: '2026',
    });
    expect(fromStoredValue(q('DATE'), null, 'bg')).toEqual({ day: '', month: '', year: '' });
    expect(fromStoredValue(q('TEXT'), null, 'bg')).toBe('');
    expect(fromStoredValue(q('MONEY'), null, 'bg')).toBe('');
  });
});

describe('fromStoredValue formats amounts for the user language', () => {
  it('MONEY groups thousands: space in bg, comma in en', () => {
    const m = q('MONEY');
    expect(fromStoredValue(m, '12345.50', 'bg')).toBe('12 345,50');
    expect(fromStoredValue(m, '12345.50', 'en')).toBe('12,345.50');
    expect(fromStoredValue(m, '1234567.05', 'bg')).toBe('1 234 567,05');
    expect(fromStoredValue(m, '0.50', 'bg')).toBe('0,50');
    expect(fromStoredValue(m, '-2500.00', 'en')).toBe('-2,500.00');
  });
  it('whole numbers are grouped without decimals', () => {
    expect(fromStoredValue(q('MONEY'), '1200', 'bg')).toBe('1 200');
    expect(fromStoredValue(q('MONEY'), '1200', 'en')).toBe('1,200');
    expect(fromStoredValue(q('MONEY'), '999', 'en')).toBe('999');
  });
  it('PERCENT with decimals uses a decimal comma in bg', () => {
    const p = q('PERCENT');
    expect(fromStoredValue(p, '12.5', 'bg')).toBe('12,5');
    expect(fromStoredValue(p, '12.5', 'en')).toBe('12.5');
    expect(fromStoredValue(p, 15, 'bg')).toBe('15');
  });
  it('round-trips through toAnswerValue in both languages', () => {
    const m = q('MONEY', { max: 10000000 });
    const amounts = ['12345.50', '0.05', '7.10', '1234567.89', '999999.99', '-2500.00'];
    for (const lang of ['bg', 'en'] as const) {
      for (const x of amounts) {
        expect(toAnswerValue(m, fromStoredValue(m, x, lang))).toEqual({ ok: x });
      }
    }
    const p = q('PERCENT', { min: 0, max: 100 });
    for (const lang of ['bg', 'en'] as const) {
      expect(toAnswerValue(p, fromStoredValue(p, '12.5', lang))).toEqual({ ok: '12.5' });
      expect(toAnswerValue(p, fromStoredValue(p, 15, lang))).toEqual({ ok: 15 });
    }
  });
});

describe('toggleMulti', () => {
  const multi = q('MULTI', {
    options: [
      { value: 'a', label: { bg: 'а', en: 'a' } },
      { value: 'b', label: { bg: 'б', en: 'b' } },
      { value: 'none', label: { bg: 'н', en: 'none' }, exclusive: true },
    ],
  });
  it('adds and removes', () => {
    expect(toggleMulti(multi, [], 'a')).toEqual(['a']);
    expect(toggleMulti(multi, ['a'], 'b')).toEqual(['a', 'b']);
    expect(toggleMulti(multi, ['a', 'b'], 'a')).toEqual(['b']);
  });
  it('an exclusive option clears the others, and another option clears it', () => {
    expect(toggleMulti(multi, ['a', 'b'], 'none')).toEqual(['none']);
    expect(toggleMulti(multi, ['none'], 'a')).toEqual(['a']);
    expect(toggleMulti(multi, ['none'], 'none')).toEqual([]);
  });
});

describe('schema, text and progress helpers', () => {
  it('supports schemaVersion 1 only (and lower)', () => {
    expect(isSupportedSchema({ schemaVersion: 1 })).toBe(true);
    expect(isSupportedSchema({ schemaVersion: 2 })).toBe(false);
  });
  it('localText picks the language and falls back to the other', () => {
    expect(localText({ bg: 'да', en: 'yes' }, 'bg')).toBe('да');
    expect(localText({ bg: 'да', en: 'yes' }, 'en')).toBe('yes');
    expect(localText({ bg: '', en: 'yes' }, 'bg')).toBe('yes');
    expect(localText(undefined, 'bg')).toBe('');
  });
  it('localText takes any language map of the pack: the app language, else English, else the first (CY19)', () => {
    // XT, the fictional test country: its own language qaa first, English second, no Bulgarian
    expect(localText({ qaa: '[[Income]]', en: 'Income' }, 'bg')).toBe('Income');
    expect(localText({ qaa: '[[Income]]', en: 'Income' }, 'en')).toBe('Income');
    expect(localText({ qaa: '[[Income]]' }, 'bg')).toBe('[[Income]]');
    expect(localText({ bg: 'Доходи' }, 'en')).toBe('Доходи');
    expect(localText(null, 'en')).toBe('');
  });
  it('progressPercent is clamped and safe on zero', () => {
    expect(progressPercent({ answered: 6, total: 17 })).toBe(35);
    expect(progressPercent({ answered: 0, total: 0 })).toBe(0);
    expect(progressPercent({ answered: 9, total: 3 })).toBe(100);
  });
  it('currency label', () => {
    expect(currencyLabel('EUR')).toBe('€');
    expect(currencyLabel('BGN')).toBe('лв');
    expect(currencyLabel('USD')).toBe('USD');
  });
});

describe('countries', () => {
  it('has the required codes, all valid ISO shapes', () => {
    const codes = COUNTRIES.map((c) => c.code);
    for (const c of ['BG', 'DE', 'GB', 'US', 'CH', 'NO', 'TR', 'UA', 'RS', 'MK']) {
      expect(codes).toContain(c);
    }
    expect(codes.every((c) => /^[A-Z]{2}$/.test(c))).toBe(true);
    expect(new Set(codes).size).toBe(codes.length);
  });
  it('searches Bulgarian and English names and codes', () => {
    expect(searchCountries('герм', 'bg').map((c) => c.code)).toEqual(['DE']);
    expect(searchCountries('germ', 'en').map((c) => c.code)).toEqual(['DE']);
    expect(searchCountries('герм', 'en').map((c) => c.code)).toEqual(['DE']);
    expect(searchCountries('gb', 'en').map((c) => c.code)).toEqual(['GB']);
    expect(searchCountries('zzz', 'en')).toEqual([]);
    expect(searchCountries('', 'en').length).toBe(COUNTRIES.length);
  });
});

describe('Api interview calls', () => {
  it('putAnswer sends If-Match with the quoted version and the CSRF header', async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const fetchImpl = (async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      if (url.endsWith('/me')) {
        return new Response(JSON.stringify({ id: 'u', roles: [], via: 'cookie', csrfToken: 'c' }));
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    }) as unknown as typeof fetch;
    const api = new Api({ baseUrl: 'http://bff.test', fetchImpl });
    await api.me();
    await api.putAnswer('case-1', 'S2', 'yes', 7);
    const put = calls[1]!;
    expect(put.url).toBe('http://bff.test/api/v1/cases/case-1/answers/S2');
    expect(put.init.method).toBe('PUT');
    const headers = put.init.headers as Record<string, string>;
    expect(headers['if-match']).toBe('"7"');
    expect(headers['x-csrf-token']).toBe('c');
    expect(put.init.body).toBe(JSON.stringify({ value: 'yes' }));
  });

  it('surfaces 409 case_changed as an ApiError', async () => {
    const fetchImpl = (async () =>
      new Response(JSON.stringify({ code: 'case_changed' }), {
        status: 409,
      })) as unknown as typeof fetch;
    const api = new Api({ baseUrl: 'http://bff.test', fetchImpl });
    const err = await api.putAnswer('c', 'k', 1, 1).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).status).toBe(409);
    expect((err as ApiError).code).toBe('case_changed');
  });
});

describe('Back is server-driven', () => {
  it('backTarget returns the previous key or nothing', async () => {
    const { backTarget } = await import('../src/interview/logic');
    expect(backTarget({ previous: 'S2' })).toBe('S2');
    expect(backTarget({ previous: null })).toBeUndefined();
    expect(backTarget({})).toBeUndefined();
  });

  it('interview() sends at as an encoded query only when given', async () => {
    const urls: string[] = [];
    const fetchImpl = (async (url: string) => {
      urls.push(url);
      return new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } });
    }) as unknown as typeof fetch;
    const api = new Api({ baseUrl: 'http://bff.test', fetchImpl });
    await api.interview('c1');
    await api.interview('c1', 'S2');
    expect(urls).toEqual([
      'http://bff.test/api/v1/cases/c1/interview',
      'http://bff.test/api/v1/cases/c1/interview?at=S2',
    ]);
  });
});
