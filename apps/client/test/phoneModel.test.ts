import { describe, expect, it } from 'vitest';
import {
  PHONE_ERRORS,
  codeOf,
  isCode,
  lastDigits,
  maskPhone,
  normalisePhone,
  secondsUntil,
  stageOf,
} from '../src/features/account/model/phone';
import { allMessages as messages } from './support/allMessages';

// test-quality: synthetic reserved test range, not a real number
const NUMBER = '+359880000001';

describe('AF21: the number as typed', () => {
  it('turns what people type into international form', () => {
    expect(normalisePhone('+359 88-000 0001')).toBe(NUMBER);
    expect(normalisePhone('+359 (88) 000.0001')).toBe(NUMBER);
    expect(normalisePhone('00359880000001')).toBe(NUMBER);
    expect(normalisePhone('  +359880000001 ')).toBe(NUMBER);
  });

  it('does not guess the country of a national number or accept anything else', () => {
    for (const bad of [
      '0880000001',
      '',
      '+',
      '+123456',
      '+1234567890123456',
      '+0123456789',
      '+359 8a8 000 0001',
      '359880000001',
    ]) {
      expect(normalisePhone(bad), bad).toBeUndefined();
    }
  });

  it('keeps the six digits of a code and nothing else', () => {
    expect(codeOf('12 34-56')).toBe('123456');
    expect(codeOf('1234567890')).toBe('123456');
    expect(codeOf('ab')).toBe('');
    expect(isCode('123456')).toBe(true);
    expect(isCode('12345')).toBe(false);
    expect(isCode('1234567')).toBe(false);
    expect(isCode('12345a')).toBe(false);
  });
});

describe('AF21: what is shown of the number', () => {
  it('hides the middle and keeps the country code and the last three digits', () => {
    expect(maskPhone(NUMBER)).toBe('+359 ••• ••• 001');
    expect(maskPhone('+1234567')).toBe('••• 567');
    expect(maskPhone(NUMBER)).not.toContain('88000');
    expect(lastDigits(NUMBER)).toBe('001');
  });

  it('knows the stage of a number', () => {
    const base = { number: NUMBER, verified: false, verifiedAt: null, codeExpiresAt: null };
    expect(stageOf({ ...base, number: null })).toBe('none');
    expect(stageOf(base)).toBe('pending');
    expect(stageOf({ ...base, verified: true })).toBe('verified');
  });
});

describe('AF21: the wait for a new code', () => {
  const now = Date.parse('2026-12-19T10:00:00Z');

  it('counts whole seconds up, never below zero', () => {
    expect(secondsUntil('2026-12-19T10:00:42Z', now)).toBe(42);
    expect(secondsUntil('2026-12-19T10:00:00.400Z', now)).toBe(1);
    expect(secondsUntil('2026-12-19T09:59:00Z', now)).toBe(0);
    expect(secondsUntil(undefined, now)).toBe(0);
    expect(secondsUntil('not a time', now)).toBe(0);
  });
});

const keysOf = (lang: 'bg' | 'en') =>
  Object.keys(messages[lang])
    .filter((k) => k.startsWith('phone.'))
    .sort();

describe('AF21: texts in both languages', () => {
  it('every phone text exists in Bulgarian and English and is not empty', () => {
    expect(keysOf('bg').length).toBeGreaterThan(40);
    expect(keysOf('en')).toEqual(keysOf('bg'));
    for (const lang of ['bg', 'en'] as const) {
      for (const key of keysOf(lang)) {
        expect((messages[lang] as Record<string, string>)[key]!.trim().length, key).toBeGreaterThan(
          0,
        );
      }
    }
  });

  it('every error code with its own text has it in both languages', () => {
    for (const code of PHONE_ERRORS) {
      for (const lang of ['bg', 'en'] as const) {
        expect(messages[lang], `${lang} ${code}`).toHaveProperty(`phone.error.${code}`);
      }
    }
  });
});
