import type { BffFirmApi } from '@taxfiller/api-types';
import { currencyLabel, formatDecimal, localText } from '../../../interview/logic';
import type { InterviewResponse } from '../../../interview/types';

type Schemas = BffFirmApi.components['schemas'];

/** Her questionnaire's progress by section (AF57, `QuestionnaireProgress` of bff-firm.yaml); no answer in it. */
export type QuestionnaireProgress = Schemas['QuestionnaireProgress'];
/** Her answers by section with the progress, for the review page and the firm's client page. */
export type QuestionnaireReview = Schemas['QuestionnaireReview'];
export type QuestionnaireSection = Schemas['QuestionnaireSection'];
export type QuestionnaireAnswer = Schemas['QuestionnaireAnswer'];
export type ReturnCase = Schemas['PortalReturnCase'];
/** The portal interview is the self-filing one (`InterviewResponse`), passed on unchanged by the BFF. */
export type QuestionnaireInterview = InterviewResponse;
export type LockReason = 'sent_for_approval' | 'approved' | 'filed';

/** The BFF's code while she has not started (the first screen shows). */
export const NOT_STARTED = 'questionnaire_not_started';
/** The firm side: no live grant or no case of this client. */
export const NOT_FOUND = 'questionnaire_not_found';
export const LOCKED = 'answers_locked';

/** Where her questionnaire lives in the portal. */
export const PORTAL_HOME = '/portal';
export const QUESTIONNAIRE_PATH = '/portal/return/questionnaire';
export const REVIEW_PATH = '/portal/return/review';

const LOCK_REASONS: readonly string[] = ['sent_for_approval', 'approved', 'filed'];

/** The lock reason the BFF sent (an unknown one reads as `sent_for_approval`, the first lock). */
export function lockReasonOf(value: unknown): LockReason {
  return (LOCK_REASONS.includes(String(value)) ? value : 'sent_for_approval') as LockReason;
}

/** The copy key of the plain line that says why the answers cannot change. */
export const lockLineKey = (reason: LockReason) => `portal.q.lock.${reason}`;

/** The index (1-based) and count of the section shown now: the `current` block, else the first not done. */
export function sectionOf(
  blocks: readonly { key: string; state: string }[],
  blockKey?: string,
): { n: number; count: number } {
  const byKey = blockKey ? blocks.findIndex((b) => b.key === blockKey) : -1;
  const current = blocks.findIndex((b) => b.state === 'current');
  const index = byKey >= 0 ? byKey : Math.max(current, 0);
  return { n: Math.min(index + 1, blocks.length), count: blocks.length };
}

const yesNo = (value: boolean, lang: 'bg' | 'en') => {
  if (lang === 'bg') return value ? 'Да' : 'Не';
  return value ? 'Yes' : 'No';
};

function scalarText(value: unknown, type: string, currency: string | null, lang: 'bg' | 'en') {
  if (typeof value === 'boolean') return yesNo(value, lang);
  if (typeof value === 'number') return String(value);
  if (typeof value !== 'string' || value === '') return undefined;
  if (type === 'MONEY') {
    const amount = formatDecimal(value, lang);
    return currency ? `${amount} ${currencyLabel(currency)}` : amount;
  }
  return type === 'PERCENT' ? `${value} %` : value;
}

/**
 * An answer as plain text for the read-only lists: the chosen options' labels, an amount with the currency, else the
 * value itself; undefined when there is nothing to show.
 */
export function answerText(
  answer: Pick<QuestionnaireAnswer, 'type' | 'value' | 'choices'>,
  currency: string | null,
  lang: 'bg' | 'en',
): string | undefined {
  if (answer.choices && answer.choices.length > 0) {
    return answer.choices.map((label) => localText(label, lang)).join(', ');
  }
  const values: unknown[] = Array.isArray(answer.value) ? answer.value : [answer.value];
  const parts = values
    .map((v) => scalarText(v, answer.type, currency, lang))
    .filter((v): v is string => v !== undefined);
  return parts.length > 0 ? parts.join(', ') : undefined;
}

/** Whether the review can be sent: every required question answered and not locked. */
export const canSend = (progress: QuestionnaireProgress) => progress.complete && !progress.locked;
