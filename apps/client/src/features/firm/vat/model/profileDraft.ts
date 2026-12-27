import { parseAmount } from './amounts';
import { parseDay } from './entryDraft';
import type { AccountingProfile, ProfileData, ProfilePatch } from './types';

type Registration = ProfileData['vatRegistrations'][number];
type Settings = ProfileData['vatSettings'][number];
type Representative = ProfileData['representatives'][number];

export const SCHEMES = [
  'cashAccounting',
  'intrastatArrivals',
  'intrastatDispatches',
  'oss',
] as const;

/** What is changed of a profile in one form: the registration, the settings and the person who files, in force now. */
export interface ProfileDraft {
  vatNumber: string;
  ground: string;
  from: string;
  to: string;
  periodKind: 'monthly' | 'quarterly';
  schemes: string[];
  coefficientYear: string;
  coefficient: string;
  representative: string;
  capacity: 'authorised' | 'representative';
}

export type ProfileProblem = 'vatNumber' | 'ground' | 'from' | 'to' | 'coefficient';

/** The latest period of a list: the open one, else the one that began last. */
export function latest<T extends { from: string }>(periods: T[]): T | undefined {
  return [...periods].sort((a, b) => b.from.localeCompare(a.from))[0];
}

const typedDay = (day: string | null | undefined) =>
  day ? `${day.slice(8, 10)}.${day.slice(5, 7)}.${day.slice(0, 4)}` : '';

export function profileDraft(profile: AccountingProfile | null, year: string): ProfileDraft {
  const data = profile?.data;
  const registration = latest(data?.vatRegistrations ?? []);
  const settings = latest(data?.vatSettings ?? []);
  const person = latest(data?.representatives ?? []);
  const coefficient = data?.creditCoefficients.find((c) => String(c.year) === year);
  return {
    vatNumber: registration?.vatNumber ?? '',
    ground: registration?.ground ?? '',
    from: typedDay(registration?.from),
    to: typedDay(registration?.to),
    periodKind: settings?.periodKind ?? 'monthly',
    schemes: SCHEMES.filter((name) => settings?.[name]),
    coefficientYear: year,
    coefficient: coefficient?.value ?? '',
    representative: person?.name ?? '',
    capacity: person?.capacity ?? 'authorised',
  };
}

/** What is wrong with the form, the first field first. */
export function profileProblem(draft: ProfileDraft): ProfileProblem | null {
  const registered = draft.vatNumber.trim() !== '';
  if (registered && !/^[A-Z]{2}[0-9A-Z]{2,13}$/.test(draft.vatNumber.trim().toUpperCase())) {
    return 'vatNumber';
  }
  if (registered && !draft.ground) return 'ground';
  if (registered && parseDay(draft.from) === null) return 'from';
  if (draft.to.trim() && parseDay(draft.to) === null) return 'to';
  const coefficient = parseAmount(draft.coefficient);
  const inRange = coefficient === '' || /^(0\.\d\d|1\.00)$/.test(coefficient ?? '');
  return inRange ? null : 'coefficient';
}

/** The list with its latest period replaced; the periods before it stay as they are. */
function withLatest<T extends { from: string }>(periods: T[], changed: T): T[] {
  const last = latest(periods);
  return [...periods.filter((p) => p !== last), changed];
}

function registrationsOf(draft: ProfileDraft, before: Registration[]): Registration[] {
  if (!draft.vatNumber.trim()) return before;
  return withLatest(before, {
    ...latest(before),
    vatNumber: draft.vatNumber.trim().toUpperCase(),
    ground: draft.ground,
    from: parseDay(draft.from) ?? '',
    to: parseDay(draft.to),
  });
}

/** The days a new setting starts from: the registration's, when nothing was set before. */
const startOf = (draft: ProfileDraft, before: { from: string } | undefined): string =>
  before?.from ?? parseDay(draft.from) ?? '';

function settingsOf(draft: ProfileDraft, before: Settings[]): Settings[] {
  const last = latest(before);
  const from = startOf(draft, last);
  if (!from) return before;
  const schemes = Object.fromEntries(SCHEMES.map((name) => [name, draft.schemes.includes(name)]));
  return withLatest(before, { ...last, ...schemes, from, periodKind: draft.periodKind });
}

function representativesOf(draft: ProfileDraft, before: Representative[]): Representative[] {
  const last = latest(before);
  const from = startOf(draft, last);
  const name = draft.representative.trim();
  if (!name || !from) return before;
  return withLatest(before, { ...last, name, capacity: draft.capacity, from });
}

/** The profile as the form leaves it. Lists go whole (a merge patch replaces them), with the older periods kept. */
export function profileBody(draft: ProfileDraft, profile: AccountingProfile | null): ProfilePatch {
  const data = profile?.data;
  const coefficients = data?.creditCoefficients ?? [];
  const year = Number(draft.coefficientYear);
  const value = parseAmount(draft.coefficient);
  const others = coefficients.filter((c) => c.year !== year);
  const own = coefficients.find((c) => c.year === year);
  return {
    vatRegistrations: registrationsOf(draft, data?.vatRegistrations ?? []),
    vatSettings: settingsOf(draft, data?.vatSettings ?? []),
    representatives: representativesOf(draft, data?.representatives ?? []),
    creditCoefficients: value ? [...others, { ...own, year, value }] : others,
  };
}
