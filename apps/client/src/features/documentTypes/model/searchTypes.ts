import type { DocumentTypeInfo } from '@taxfiller/api-types';
import type { TypeBook } from './typeBook';

/** More hits than this are not a choice any more: the person types another word. */
export const MAX_HITS = 30;

interface TypeHits {
  items: DocumentTypeInfo[];
  /** How many match, also those not listed. */
  total: number;
}

/** Lower case, without accents, punctuation as spaces: "чл. 45, ал.1" finds "чл 45 ал 1". */
function plain(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

/** 0 the title begins with the words, 1 the title holds them, 2 the help text does; undefined for no match. */
function rankOf(type: DocumentTypeInfo, query: string): number | undefined {
  const words = query.split(' ');
  const titles = [plain(type.title.bg), plain(type.title.en)];
  if (titles.some((t) => t.startsWith(query))) return 0;
  if (titles.some((t) => words.every((w) => t.includes(w)))) return 1;
  const all = [...titles, plain(type.help.bg), plain(type.help.en)].join(' ');
  return words.every((w) => all.includes(w)) ? 2 : undefined;
}

/** The types that hold every word of `text` in their title or help, in either language; titles first. */
export function searchTypes(book: TypeBook, text: string): TypeHits {
  const query = plain(text);
  if (query === '') return { items: [], total: 0 };
  const ranked = book.items.flatMap((item) => {
    const rank = rankOf(item, query);
    return rank === undefined ? [] : [{ item, rank }];
  });
  ranked.sort((a, b) => a.rank - b.rank); // stable: the registry's order inside a rank
  return { items: ranked.slice(0, MAX_HITS).map((r) => r.item), total: ranked.length };
}
