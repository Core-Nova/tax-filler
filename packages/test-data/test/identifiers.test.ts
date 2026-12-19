import { describe, expect, it } from 'vitest';
import {
  egnBirthDate,
  isBulgarianIban,
  isValidEgn,
  isValidEik,
  isValidIban,
  isValidLnch,
} from '../src/identifiers.js';
import { Synthetic } from '../src/synthetic.js';

describe('EGN', () => {
  it('accepts hand-checked numbers', () => {
    // 8001010008: weights give 30, 30 mod 11 = 8
    expect(isValidEgn('8001010008')).toBe(true);
    // 7501020018: weights give 63, 63 mod 11 = 8
    expect(isValidEgn('7501020018')).toBe(true);
  });

  it('rejects a wrong check digit, wrong length, letters and impossible dates', () => {
    expect(isValidEgn('8001010009')).toBe(false);
    expect(isValidEgn('800101000')).toBe(false);
    expect(isValidEgn('80010100O8')).toBe(false);
    expect(isValidEgn('8013010000')).toBe(false); // month 13
    expect(isValidEgn('8002300000')).toBe(false); // 30 February
  });

  it('decodes the century from the month', () => {
    expect(egnBirthDate('8001010008')).toEqual(new Date(Date.UTC(1980, 0, 1)));
    // test-quality: synthetic made-up EGN with a valid check digit: the validator under test must accept it
    expect(egnBirthDate('0541010000')).toEqual(new Date(Date.UTC(2005, 0, 1)));
    expect(egnBirthDate('9921010000')).toEqual(new Date(Date.UTC(1899, 0, 1)));
  });

  it('detects every single-digit change', () => {
    const valid = '8001010008';
    for (let i = 0; i < 9; i++) {
      for (const d of '0123456789') {
        if (d === valid[i]) continue;
        const changed = valid.slice(0, i) + d + valid.slice(i + 1);
        // a changed date part may also make the date impossible; either way it must not validate
        expect(isValidEgn(changed), changed).toBe(false);
      }
    }
  });
});

describe('EIK', () => {
  it('accepts a hand-checked number and rejects a changed one', () => {
    // 831650349: 8+6+3+24+25+0+21+32 = 119, 119 mod 11 = 9
    expect(isValidEik('831650349')).toBe(true);
    expect(isValidEik('831650348')).toBe(false);
    expect(isValidEik('83165034')).toBe(false);
    expect(isValidEik('83165034X')).toBe(false);
  });

  it('uses the second weight set when the first remainder is ten', () => {
    let found = 0;
    for (let n = 10_000_000; n <= 10_002_000; n++) {
      const eight = String(n);
      let first = 0;
      for (let i = 0; i < 8; i++) first += Number(eight[i]) * (i + 1);
      if (first % 11 !== 10) continue;
      let second = 0;
      for (let i = 0; i < 8; i++) second += Number(eight[i]) * (i + 3);
      const expected = second % 11 === 10 ? 0 : second % 11;
      expect(isValidEik(eight + expected)).toBe(true);
      found++;
    }
    expect(found).toBeGreaterThan(0);
  });

  it('validates thirteen digit branch numbers', () => {
    const base = '831650349';
    const branch = '001';
    // digits 8 to 11 of the 13-digit number are weighted 2, 7, 3, 5
    const digits = base + branch;
    const weights = [2, 7, 3, 5];
    let sum = 0;
    for (let i = 0; i < 4; i++) sum += Number(digits[8 + i]) * (weights[i] ?? 0);
    const rem = sum % 11;
    const check = rem === 10 ? 0 : rem;
    expect(isValidEik(base + branch + check)).toBe(true);
    expect(isValidEik(base + branch + ((check + 1) % 10))).toBe(false);
  });
});

describe('LNCh', () => {
  it('uses the weighted sum mod ten', () => {
    // 100000000 -> 1*21 = 21 -> 1
    expect(isValidLnch('1000000001')).toBe(true);
    expect(isValidLnch('1000000002')).toBe(false);
  });
});

describe('IBAN', () => {
  it('validates the published examples', () => {
    // test-quality: synthetic the published example IBAN: the validator under test must accept it
    expect(isValidIban('BG80BNBG96611020345678')).toBe(true);
    // test-quality: synthetic the published example IBAN: the validator under test must accept it
    expect(isBulgarianIban('BG80 BNBG 9661 1020 3456 78')).toBe(true);
    // test-quality: synthetic the published example IBAN: the validator under test must accept it
    expect(isValidIban('GB82WEST12345698765432')).toBe(true);
    // test-quality: synthetic the published example IBAN: the validator under test must accept it
    expect(isBulgarianIban('GB82WEST12345698765432')).toBe(false);
    expect(isValidIban('BG81BNBG96611020345678')).toBe(false);
    expect(isValidIban('BG80')).toBe(false);
  });
});

describe('Synthetic', () => {
  it('always produces valid identities and is reproducible per seed', () => {
    const a = new Synthetic(7);
    const b = new Synthetic(7);
    for (let i = 0; i < 500; i++) {
      const p = a.person();
      expect(p).toEqual(b.person());
      expect(isValidEgn(p.egn)).toBe(true);
      expect(isBulgarianIban(p.iban)).toBe(true);
      expect(isValidEik(a.eik())).toBe(true);
      b.eik();
    }
  });

  it('gives different people for different seeds', () => {
    expect(new Synthetic(1).person()).not.toEqual(new Synthetic(2).person());
  });
});
