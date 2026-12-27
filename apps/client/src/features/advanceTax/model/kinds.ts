/** Finding a kind of income by plain words. */
import type { AdvanceTaxKind } from '@taxfiller/api-types';
import { copyOrUndefined } from '../../../i18n/copy';
import type { Language } from '../../../i18n/messages';
import { localText } from '../../../interview/logic';

/**
 * What a kind is in everyday words ("a civil contract, a fee"). The pack has only the name of the law; a kind this app has no
 * words for, as in another country, shows its name alone.
 */
export function kindHelp(country: string, code: string, lang: Language): string {
  return copyOrUndefined(lang, `advanceTax.kindHelp.${country}.${code}`) ?? '';
}

const LANGUAGES: readonly Language[] = ['bg', 'en'];

/** All a person may type to find the kind: its name, group and everyday words in both languages, and its code. */
function wordsOf(kind: AdvanceTaxKind, country: string): string {
  const texts = LANGUAGES.flatMap((lang) => [
    localText(kind.name, lang),
    localText(kind.groupName, lang),
    kindHelp(country, kind.code, lang),
  ]);
  return [...texts, kind.code].join(' ').toLowerCase();
}

/** The kinds that hold every word of [query], in the pack's order. */
export function searchKinds(
  kinds: readonly AdvanceTaxKind[],
  query: string,
  country: string,
): AdvanceTaxKind[] {
  const wanted = query.toLowerCase().split(/\s+/).filter(Boolean);
  return kinds.filter((kind) => {
    const words = wordsOf(kind, country);
    return wanted.every((w) => words.includes(w));
  });
}

interface KindGroup {
  key: string;
  kinds: AdvanceTaxKind[];
}

/** The kinds by the group they are taxed in, in the pack's order. */
export function kindGroups(kinds: readonly AdvanceTaxKind[]): KindGroup[] {
  const keys = [...new Set(kinds.map((k) => k.group))];
  return keys.map((key) => ({ key, kinds: kinds.filter((k) => k.group === key) }));
}
