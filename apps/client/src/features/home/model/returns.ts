/** The returns of a person grouped by country and tax year, and the ones they may still start (CY17). */
import type { HomeView, Jurisdictions, PackJurisdiction } from '@taxfiller/api-types';
import type { CaseInfo } from '../../../interview/types';

export interface ReturnGroup {
  country: string;
  /** Newest year first. */
  cases: CaseInfo[];
}

/** The country of a case; a case from before countries existed is Bulgarian. */
export function countryOf(c: CaseInfo): string {
  return c.jurisdiction?.country ?? c.country ?? 'BG';
}

/** The person's own returns (a correction belongs to its original), by country, then newest year first. */
export function groupReturns(cases: CaseInfo[]): ReturnGroup[] {
  const groups = new Map<string, CaseInfo[]>();
  for (const c of cases.filter((x) => x.kind !== 'corrective')) {
    const country = countryOf(c);
    groups.set(country, [...(groups.get(country) ?? []), c]);
  }
  return [...groups.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([country, list]) => ({ country, cases: list.sort((a, b) => b.taxYear - a.taxYear) }));
}

/** The country is named only when more than one country is in play: among the returns and the ones to start. */
export function showCountry(groups: ReturnGroup[], choices: PackJurisdiction[] = []): boolean {
  return new Set([...groups.map((g) => g.country), ...choices.map((c) => c.country)]).size > 1;
}

/**
 * Where a new return may start: an open pack without a return of this person. Offered only while more than one
 * pack is open, so with one country and one year the person sees nothing new and the main button starts it.
 */
export function startChoices(listing: Jurisdictions | null, cases: CaseInfo[]): PackJurisdiction[] {
  const open = (listing?.jurisdictions ?? []).filter((j) => j.status === 'open');
  if (open.length < 2) return [];
  const have = new Set(
    cases
      .filter((c) => c.kind !== 'corrective')
      .map((c) => `${countryOf(c)}/${c.jurisdiction?.taxYear ?? c.taxYear}`),
  );
  return open.filter((j) => !have.has(`${j.country}/${j.taxYear}`));
}

/** Nothing to show for one return and nothing to start: Home then looks as it always did. */
export function showReturns(groups: ReturnGroup[], choices: PackJurisdiction[]): boolean {
  const count = groups.reduce((n, g) => n + g.cases.length, 0);
  return count > 1 || choices.length > 0;
}

/** The server's word on one return: its status and why (`HomeView.returns`, G16). */
export type ReturnState = NonNullable<HomeView['returns']>[number];

/** The state of one return by case id; undefined when the server sent none for it. */
export function stateOf(
  states: ReturnState[] | undefined,
  caseId: string,
): ReturnState | undefined {
  return states?.find((s) => s.caseId === caseId);
}

/**
 * The message key and parameters of the reason sentence, or null when the code is not one this app knows (then
 * only the status word shows). The count is put in by the caller.
 */
export function reasonKey(
  state: ReturnState | undefined,
  known: (key: string) => boolean,
): string | null {
  if (!state) return null;
  const key = `home.returns.reason.${state.reason.code}`;
  return known(key) ? key : null;
}
