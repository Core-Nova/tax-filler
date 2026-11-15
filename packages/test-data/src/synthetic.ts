// Synthetic test identities with valid checksums. Port of libs/validation/.../Synthetic.kt.
// Never real people: names are obviously fake and numbers come from a seed.
import { eikCheck9, egnCheckDigit, ibanMod97 } from './identifiers.js';

export interface Person {
  firstName: string;
  middleName: string;
  familyName: string;
  egn: string;
  iban: string;
}

export interface Company {
  name: string;
  eik: string;
}

const DAY_MS = 24 * 60 * 60 * 1000;
const BASE_BIRTH = Date.UTC(1950, 0, 1);

/** mulberry32: small deterministic PRNG; the same seed always gives the same sequence. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pad(n: number, width: number): string {
  return String(n).padStart(width, '0');
}

export class Synthetic {
  private readonly random: () => number;

  constructor(seed = 42) {
    this.random = mulberry32(seed);
  }

  /** Integer in [from, until). */
  private nextInt(from: number, until: number): number {
    return from + Math.floor(this.random() * (until - from));
  }

  private nextBoolean(): boolean {
    return this.random() < 0.5;
  }

  private randomBirthDate(): Date {
    return new Date(BASE_BIRTH + this.nextInt(0, 365 * 55) * DAY_MS);
  }

  /** EGN for the given UTC birth date (random when omitted). Years 1800 to 2099 only. */
  egn(birth: Date = this.randomBirthDate(), male: boolean = this.nextBoolean()): string {
    const year = birth.getUTCFullYear();
    let month = birth.getUTCMonth() + 1;
    if (year >= 1800 && year <= 1899) month += 20;
    else if (year >= 2000 && year <= 2099) month += 40;
    else if (year < 1800 || year > 1999) throw new Error(`year out of range: ${year}`);
    const region = this.nextInt(0, 100);
    const sexDigit = this.nextInt(0, 5) * 2 + (male ? 0 : 1);
    const nine =
      pad(year % 100, 2) +
      pad(month, 2) +
      pad(birth.getUTCDate(), 2) +
      pad(region, 2) +
      String(sexDigit);
    return nine + String(egnCheckDigit(nine));
  }

  /** ЕИК with a valid check digit (nine digits). */
  eik(): string {
    let eight = '';
    for (let i = 0; i < 8; i++) eight += String(this.nextInt(0, 10));
    return eight + String(eikCheck9(eight + '0'));
  }

  /** Bulgarian IBAN with bank code TEST and a valid mod-97 checksum. */
  bulgarianIban(): string {
    const bban = 'TEST' + pad(this.nextInt(0, 1_000_000), 6) + pad(this.nextInt(0, 100_000_000), 8);
    const check = 98 - ibanMod97(`BG00${bban}`);
    return `BG${pad(check, 2)}${bban}`;
  }

  person(): Person {
    const male = this.nextBoolean();
    const firstName = male ? 'Тест' : 'Теста';
    const middleName = male ? 'Примеров' : 'Примерова';
    const familyName = (male ? 'Образцов' : 'Образцова') + String(this.nextInt(1, 1000));
    const egn = this.egn(this.randomBirthDate(), male);
    const iban = this.bulgarianIban();
    return { firstName, middleName, familyName, egn, iban };
  }

  company(): Company {
    const name = `Примерна Фирма ${this.nextInt(1, 1000)} ЕООД`;
    return { name, eik: this.eik() };
  }
}
