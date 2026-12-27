import { parseDay, typedDay } from '../../accounting/model/days';
import { latest } from '../../accounting/model/periods';
import type { AccountingProfile, ProfileData } from '../../vat/model/types';

type Facts = ProfileData['payroll'][number];

/** Whether the company has employees and its main activity for the accident fund, as typed. */
export interface EmployerDraft {
  hasEmployees: boolean;
  activityCode: string;
  from: string;
}

export type EmployerProblem = 'activityCode' | 'from';

/** What holds now: the period that began last. */
export const employerFacts = (profile: AccountingProfile | null): Facts | undefined =>
  latest(profile?.data.payroll ?? []);

export function employerDraft(profile: AccountingProfile | null): EmployerDraft {
  const facts = employerFacts(profile);
  return {
    hasEmployees: facts?.hasEmployees ?? true,
    activityCode: facts?.activityCode ?? '',
    from: typedDay(facts?.from),
  };
}

export function employerProblem(draft: EmployerDraft): EmployerProblem | null {
  if (!/^(\d{2})?$/.test(draft.activityCode.trim())) return 'activityCode';
  return parseDay(draft.from) === null ? 'from' : null;
}

/**
 * The periods with this one in force: a later first day starts a new period and ends the one before it the day before; the
 * same day corrects it.
 */
export function employerPeriods(draft: EmployerDraft, before: Facts[]): Facts[] {
  const from = parseDay(draft.from) ?? '';
  const facts: Facts = {
    hasEmployees: draft.hasEmployees,
    activityCode: draft.activityCode.trim() || null,
    from,
    to: null,
  };
  const last = latest(before);
  if (!last || last.from >= from) return [...before.filter((p) => p !== last), facts];
  const end = new Date(`${from}T00:00:00Z`);
  end.setUTCDate(end.getUTCDate() - 1);
  const ended = { ...last, to: last.to ?? end.toISOString().slice(0, 10) };
  return [...before.filter((p) => p !== last), ended, facts];
}
