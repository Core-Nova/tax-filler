import { describe, expect, it } from 'vitest';
import { allMessages as messages } from './support/allMessages';

/**
 * Q06: the Bulgarian and English catalogues say the same things. Same keys, same `{placeholders}`, no empty
 * text, Cyrillic in every Bulgarian line that has words, no Cyrillic in English (an untranslated copy shows
 * as Bulgarian text on an English screen), and no English line copied unchanged into Bulgarian.
 */
type Catalogue = Record<string, string>;
const bg = messages.bg as unknown as Catalogue;
const en = messages.en as unknown as Catalogue;

/** Lines that read the same in both languages (brand names, codes, symbols). */
const SAME_IN_BOTH = new Set<string>(['app.name']);
/** Lines that hold Cyrillic in English on purpose: the language switch names the other language in its own
 * script, and the form asks for the official Bulgarian term next to the English one. */
const CYRILLIC_IN_EN = new Set<string>([
  'lang.switch',
  'repairedHome.region',
  'repairedHome.municipality',
]);
/** Lines in Bulgarian without Cyrillic on purpose: the language switch ("English"). */
const LATIN_IN_BG = new Set<string>(['lang.switch']);

const placeholders = (text: string): string[] =>
  [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]!).sort();
const hasCyrillic = (text: string): boolean => /\p{Script=Cyrillic}/u.test(text);
const hasLatinWord = (text: string): boolean => /[A-Za-z]{3,}/.test(text.replace(/\{\w+\}/g, ''));

describe('message catalogues', () => {
  it('have the same keys', () => {
    const onlyBg = Object.keys(bg).filter((k) => !(k in en));
    const onlyEn = Object.keys(en).filter((k) => !(k in bg));
    expect({ onlyBg, onlyEn }).toEqual({ onlyBg: [], onlyEn: [] });
  });

  it('use the same placeholders in both languages', () => {
    const differ = Object.keys(bg).filter(
      (k) => k in en && placeholders(bg[k]!).join() !== placeholders(en[k]!).join(),
    );
    expect(differ).toEqual([]);
  });

  it('have no empty text', () => {
    for (const lang of [bg, en]) {
      expect(Object.keys(lang).filter((k) => lang[k]!.trim() === '')).toEqual([]);
    }
  });

  it('have no Cyrillic in English', () => {
    expect(Object.keys(en).filter((k) => !CYRILLIC_IN_EN.has(k) && hasCyrillic(en[k]!))).toEqual(
      [],
    );
  });

  it('have Cyrillic in every Bulgarian line that holds a Latin word', () => {
    // a Bulgarian line that is only Latin words is an English line left in the Bulgarian catalogue
    const english = Object.keys(bg).filter(
      (k) =>
        !SAME_IN_BOTH.has(k) && !LATIN_IN_BG.has(k) && hasLatinWord(bg[k]!) && !hasCyrillic(bg[k]!),
    );
    expect(english).toEqual([]);
  });

  it('do not copy an English line unchanged into Bulgarian', () => {
    const copied = Object.keys(bg).filter(
      (k) => !SAME_IN_BOTH.has(k) && k in en && bg[k] === en[k] && hasLatinWord(bg[k]!),
    );
    expect(copied).toEqual([]);
  });
});
