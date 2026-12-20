import type { AnswerValue, Question } from '../../../interview/types';
import type { Consents } from './consents';

/** The consent purpose of disability data (V13, Art. 9(2)(a) GDPR) and the version identity has in force. */
export const HEALTH_PURPOSE = 'health_data';

/** The code filing answers with when a health answer or a disabled child is saved without the consent. */
export const HEALTH_CONSENT_REQUIRED = 'health_consent_required';

/**
 * The questionnaire answers that are health data, per country. They mirror filing's setting
 * `taxfiller.filing.health-data.countries.<CC>.answers` (BG 2025/2026: L2 a child with a disability decision, L3 the
 * person's own) until the rule packs mark them and the server tells the client [verify]. The one place with these keys.
 */
const HEALTH_QUESTIONS: Record<string, readonly string[]> = { BG: ['L2', 'L3'] };

/** The country of a case that has none in its data: every case so far is Bulgarian. */
const DEFAULT_COUNTRY = 'BG';

/** True for a question whose answer is health data in the case's country. */
export function isHealthQuestion(country: string | undefined, key: string): boolean {
  return (HEALTH_QUESTIONS[country ?? DEFAULT_COUNTRY] ?? []).includes(key);
}

/**
 * The answer that says "none" and needs no consent (filing's `free-values`: `no`, `0`), or null when the question has
 * no such answer. The person who declines the consent answers this, so the interview can go on.
 */
export function noneValueFor(question: Question): AnswerValue | null {
  let none: AnswerValue | null = null;
  if (question.type === 'SINGLE' && question.options?.some((o) => o.value === 'no')) none = 'no';
  if (question.type === 'NUMBER') none = 0;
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
