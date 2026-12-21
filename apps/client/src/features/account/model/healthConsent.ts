import type { AnswerValue, Question } from '../../../interview/types';
import type { Consents } from './consents';

/** The consent purpose of disability data (V13, Art. 9(2)(a) GDPR) and the version identity has in force. */
export const HEALTH_PURPOSE = 'health_data';

/** The code filing answers with when a health answer or a disabled child is saved without the consent. */
export const HEALTH_CONSENT_REQUIRED = 'health_consent_required';

/** The data category a rule pack marks on a question whose answer is health data (V35, `Question.dataCategory`). */
const HEALTH_CATEGORY = 'health';

/** True for a question the rule pack marks as health data; the pack decides, per country and year. */
export function isHealthQuestion(question: Question): boolean {
  return question.dataCategory === HEALTH_CATEGORY;
}

/**
 * The answer that says "none" and needs no consent (the first of the pack's `noneValues`, in the shape the question's
 * type sends), or null when the question has none. The person who declines the consent answers this, so the interview
 * can go on.
 */
export function noneValueFor(question: Question): AnswerValue | null {
  const first = question.noneValues?.[0];
  let none: AnswerValue | null = first ?? null;
  if (first !== undefined && question.type === 'MULTI') none = [first];
  if (first !== undefined && (question.type === 'NUMBER' || question.type === 'PERCENT')) {
    none = Number(first);
  }
  return none;
}

/** Where the consent stands for this person. */
export type HealthConsentStatus = 'loading' | 'error' | 'unavailable' | 'given' | 'needed';

/** `unavailable`: identity does not show the consents (someone acting for the owner, or no such purpose). */
export function healthConsentStatus(
  consents: Consents | undefined,
  failure: 'none' | 'unavailable' | 'error',
): HealthConsentStatus {
  if (failure === 'unavailable') return 'unavailable';
  if (failure === 'error') return 'error';
  if (!consents) return 'loading';
  const purpose = consents.purposes.find((p) => p.purpose === HEALTH_PURPOSE);
  if (!purpose) return 'unavailable';
  return purpose.status === 'given' ? 'given' : 'needed';
}

/** The version of the purpose in force, which a "given" decision names. */
export function healthConsentVersion(consents: Consents | undefined): string {
  return consents?.purposes.find((p) => p.purpose === HEALTH_PURPOSE)?.currentVersion ?? '1';
}

/**
 * Whether the consent step stands before the question: the flag is on, the question is health data, and the consent is
 * not given. When identity hides the consents (a delegate) the step stands only after filing refused (`refused`): the
 * accountant's own cases need no consent, a client's return does.
 */
export function stepNeeded(status: HealthConsentStatus, refused: boolean): boolean {
  if (status === 'needed') return true;
  if (status === 'unavailable') return refused;
  return false;
}
