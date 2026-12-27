import { parseAmount } from '../../accounting/model/amounts';
import { parseDay, typedDay } from '../../accounting/model/days';
import type { Absence, AbsenceCreate } from './types';

/** An absence as typed. There is no field for a diagnosis, a sick-note number or a reason, on purpose. */
export interface AbsenceDraft {
  contractId: string;
  kind: string;
  from: string;
  to: string;
  continuation: boolean;
  insuredElsewhere: boolean;
  dailyPay: string;
}

export type AbsenceProblem = 'contractId' | 'kind' | 'from' | 'to' | 'dailyPay';

export function absenceDraft(absence: Absence | null, contractId = ''): AbsenceDraft {
  const data = absence?.data;
  return {
    contractId: data?.contractId ?? contractId,
    kind: data?.kind ?? '',
    from: typedDay(data?.from),
    to: typedDay(data?.to),
    continuation: data?.continuation ?? false,
    insuredElsewhere: data?.insuredElsewhere ?? false,
    dailyPay: data?.dailyPay ?? '',
  };
}

/** What is wrong with the form, the first field first. */
export function absenceProblem(draft: AbsenceDraft): AbsenceProblem | null {
  if (!draft.contractId) return 'contractId';
  if (!draft.kind) return 'kind';
  const from = parseDay(draft.from);
  const to = parseDay(draft.to);
  if (from === null) return 'from';
  if (to === null || to < from) return 'to';
  return parseAmount(draft.dailyPay) === null ? 'dailyPay' : null;
}

export const absenceBody = (draft: AbsenceDraft): AbsenceCreate => ({
  contractId: draft.contractId,
  kind: draft.kind,
  from: parseDay(draft.from) ?? '',
  to: parseDay(draft.to) ?? '',
  continuation: draft.continuation,
  insuredElsewhere: draft.insuredElsewhere,
  dailyPay: parseAmount(draft.dailyPay) || null,
});

/** The next part of the same absence: it starts the day after this one, and the person says what kind it is. */
export function nextPart(draft: AbsenceDraft): AbsenceDraft {
  const at = new Date(`${parseDay(draft.to) ?? ''}T00:00:00Z`);
  at.setUTCDate(at.getUTCDate() + 1);
  const from = typedDay(at.toISOString().slice(0, 10));
  return { ...absenceDraft(null, draft.contractId), from };
}
