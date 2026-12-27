import type { AccountRole, AccountTag, AccountType, BookAccount } from './types';

export const TYPES: AccountType[] = ['asset', 'liability', 'equity', 'income', 'expense'];
export const ROLES: AccountRole[] = ['cash', 'bank', 'receivable', 'payable', 'result'];
export const TAGS: AccountTag[] = [
  'representative',
  'social_in_kind',
  'fine',
  'donation',
  'undocumented',
  'private_use',
  'related_party',
  'depreciation',
  'income_tax',
];

/** The name of an account in the language of the screen; the Bulgarian one when nobody wrote the English. */
export const nameOf = ({ data }: BookAccount, lang: 'bg' | 'en'): string =>
  lang === 'en' && data.nameEn ? data.nameEn : data.name;

/** An account as people say it: its number, then its name. */
export const accountLabel = (account: BookAccount, lang: 'bg' | 'en'): string =>
  `${account.data.code} ${nameOf(account, lang)}`;

const matches = ({ data }: BookAccount, text: string): boolean =>
  data.code.toLowerCase().startsWith(text) ||
  data.name.toLowerCase().includes(text) ||
  (data.nameEn ?? '').toLowerCase().includes(text);

/** The accounts a typed text means: a number from its start, or a part of the name in either language. */
export function searchAccounts(chart: BookAccount[], typed: string): BookAccount[] {
  const text = typed.trim().toLowerCase();
  return text === '' ? chart : chart.filter((account) => matches(account, text));
}

/** The open account with exactly this number; a closed one takes no new entries. */
export const accountOf = (chart: BookAccount[], code: string): BookAccount | undefined =>
  chart.find((a) => a.data.code === code.trim() && a.status.key === 'active');

const SUGGESTED = 6;

/** What to offer while a number is typed; nothing once it is a whole number of the chart. */
export function suggestedAccounts(chart: BookAccount[], typed: string): BookAccount[] {
  if (typed.trim() === '' || accountOf(chart, typed)) return [];
  const open = chart.filter((a) => a.status.key === 'active');
  return searchAccounts(open, typed).slice(0, SUGGESTED);
}

/** The accounts by what they are, in the order of a balance sheet and then the result; empty groups are left out. */
export function groupedAccounts(
  accounts: BookAccount[],
): { type: AccountType; items: BookAccount[] }[] {
  return TYPES.map((type) => ({
    type,
    items: accounts
      .filter((a) => a.data.type === type)
      .sort((a, b) => a.data.code.localeCompare(b.data.code, 'en')),
  })).filter((group) => group.items.length > 0);
}
