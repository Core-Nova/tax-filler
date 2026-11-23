import { Synthetic, isValidEgn as refEgn, isValidEik as refEik } from '@taxfiller/test-data';
import { describe, expect, it } from 'vitest';
import {
  allowedKinds,
  checkIdentifier,
  isValidEgn,
  isValidEik,
  isValidLnch,
  lnchCheckDigit,
  maxIdentifierLength,
} from '../src/interview/identifiers';

/** A synthetic LNCH: nine digits and the computed check digit. Never a real number. */
function lnch(nine: string): string {
  return nine + String(lnchCheckDigit(nine));
}

const born = (year: number) => new Date(Date.UTC(year, 5, 15));

/** Changes the last digit so the checksum is wrong. */
function breakLast(value: string): string {
  return value.slice(0, -1) + String((Number(value.at(-1)) + 1) % 10);
}

describe('EGN', () => {
  const synthetic = new Synthetic(7);
  const egns = Array.from({ length: 50 }, () => synthetic.egn());

  it('accepts synthetic numbers with a computed check digit', () => {
    for (const egn of egns) expect(isValidEgn(egn)).toBe(true);
  });

  it('agrees with the shared test-data validator', () => {
    for (const egn of egns) expect(isValidEgn(egn)).toBe(refEgn(egn));
    for (const egn of egns) expect(isValidEgn(breakLast(egn))).toBe(refEgn(breakLast(egn)));
  });

  it('refuses a wrong check digit', () => {
    for (const egn of egns) expect(isValidEgn(breakLast(egn))).toBe(false);
  });

  it('refuses wrong length and non-digits', () => {
    expect(isValidEgn('')).toBe(false);
    expect(isValidEgn(egns[0]!.slice(0, 9))).toBe(false);
    expect(isValidEgn(`${egns[0]!}0`)).toBe(false);
    expect(isValidEgn(`${egns[0]!.slice(0, 9)}x`)).toBe(false);
  });

  it('refuses an impossible birth date even with a matching check digit', () => {
    const weights = [2, 4, 8, 5, 10, 9, 7, 3, 6];
    // 31 February 1990; month 13; month 00
    for (const nine of ['900231123', '901301123', '900001123']) {
      const sum = [...nine].reduce((s, c, i) => s + Number(c) * weights[i]!, 0);
      const check = sum % 11 === 10 ? 0 : sum % 11;
      expect(isValidEgn(nine + String(check))).toBe(false);
    }
  });

  it('knows the 1800s and 2000s month offsets', () => {
    for (const year of [1899, 1950, 2005, 2040]) {
      expect(isValidEgn(synthetic.egn(born(year)))).toBe(true);
    }
  });
});

describe('LNCH', () => {
  it('accepts a number with the computed check digit', () => {
    for (const nine of ['123456789', '000000001', '987654321']) {
      expect(isValidLnch(lnch(nine))).toBe(true);
    }
  });

  it('refuses a wrong check digit, wrong length and non-digits', () => {
    expect(isValidLnch(breakLast(lnch('123456789')))).toBe(false);
    expect(isValidLnch('12345')).toBe(false);
    expect(isValidLnch('12345678901')).toBe(false);
    expect(isValidLnch('12345678a1')).toBe(false);
  });
});

describe('EIK', () => {
  const synthetic = new Synthetic(11);
  const eiks = Array.from({ length: 40 }, () => synthetic.eik());

  it('accepts nine-digit synthetic numbers and agrees with test-data', () => {
    for (const eik of eiks) {
      expect(isValidEik(eik)).toBe(true);
      expect(isValidEik(eik)).toBe(refEik(eik));
    }
  });

  it('refuses a wrong check digit', () => {
    for (const eik of eiks) expect(isValidEik(breakLast(eik))).toBe(false);
  });

  it('accepts a thirteen-digit branch number and refuses a broken one', () => {
    const base = eiks[0]!;
    const branches = Array.from({ length: 10000 }, (_, i) => base + String(i).padStart(4, '0'));
    const valid = branches.find((b) => refEik(b));
    expect(valid).toBeDefined();
    expect(isValidEik(valid!)).toBe(true);
    expect(isValidEik(breakLast(valid!))).toBe(false);
  });

  it('refuses other lengths and non-digits', () => {
    expect(isValidEik('12345678')).toBe(false);
    expect(isValidEik('12345678901')).toBe(false);
    expect(isValidEik('12345678x')).toBe(false);
  });
});

describe('checkIdentifier', () => {
  const egn = new Synthetic(3).egn();
  const eik = new Synthetic(3).eik();

  it('returns the digits for a valid number of an allowed kind', () => {
    expect(checkIdentifier(egn, ['EGN'])).toEqual({ ok: egn });
    expect(checkIdentifier(` ${egn.slice(0, 5)} ${egn.slice(5)} `, ['EGN'])).toEqual({ ok: egn });
    expect(checkIdentifier(eik, ['EIK'])).toEqual({ ok: eik });
    expect(checkIdentifier(lnch('123456789'), ['LNCH'])).toEqual({ ok: lnch('123456789') });
  });

  it('accepts any allowed kind when several are allowed', () => {
    const all = allowedKinds(undefined);
    expect(checkIdentifier(egn, all)).toEqual({ ok: egn });
    expect(checkIdentifier(eik, all)).toEqual({ ok: eik });
    expect(checkIdentifier(lnch('123456789'), all)).toEqual({ ok: lnch('123456789') });
  });

  it('gives the error code per failure', () => {
    expect(checkIdentifier('', ['EGN'])).toEqual({ error: 'required' });
    expect(checkIdentifier('12ab', ['EGN'])).toEqual({ error: 'identifier_digits_only' });
    expect(checkIdentifier('12345', ['EGN'])).toEqual({ error: 'identifier_length' });
    expect(checkIdentifier(eik, ['EGN'])).toEqual({ error: 'identifier_length' });
    expect(checkIdentifier(breakLast(egn), ['EGN'])).toEqual({ error: 'identifier_checksum' });
    expect(checkIdentifier(breakLast(egn), ['EGN', 'EIK'])).toEqual({
      error: 'identifier_checksum',
    });
  });

  it('allowedKinds drops unknown names and falls back to all three', () => {
    expect(allowedKinds(['EGN', 'XYZ'])).toEqual(['EGN']);
    expect(allowedKinds(['XYZ'])).toEqual(['EGN', 'LNCH', 'EIK']);
    expect(allowedKinds([])).toEqual(['EGN', 'LNCH', 'EIK']);
    expect(maxIdentifierLength(['EGN'])).toBe(10);
    expect(maxIdentifierLength(['EIK'])).toBe(13);
  });
});
