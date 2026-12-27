/**
 * The short profile of "My obligations" (TX20) as pure functions: which questions are asked for these answers, what
 * comes next, how far the person is. The rule pack decides everything about a question; nothing here knows a country, a
 * tax or a question by name.
 */
import type { ObligationQuestion } from '@taxfiller/api-types';
import type { DateParts } from '../../../interview/logic';
import { isEmptyInput, toAnswerValue } from '../../../interview/logic';

/** One answer: `yes`, `no`, an option or an ISO date; a list for a question with several answers (empty: none of them). */
export type ProfileAnswer = string | string[];
export type ProfileAnswers = Readonly<Record<string, ProfileAnswer>>;

const FIRST_YEAR = 1900;
const LAST_YEAR = 2100;

function holds(answer: ProfileAnswer | undefined, any: readonly string[]): boolean {
  if (answer === undefined) return false;
  return Array.isArray(answer) ? answer.some((a) => any.includes(a)) : any.includes(answer);
}

/**
 * The questions to ask, in the pack's order: those with no condition, and those with a condition that holds for a
 * question that is itself asked. The pack names earlier questions only, so one pass is enough.
 */
export function askedQuestions(
  questions: readonly ObligationQuestion[],
  answers: ProfileAnswers,
): ObligationQuestion[] {
  const asked = new Set<string>();
  for (const q of questions) {
    const applies =
      q.askWhen.length === 0 ||
      q.askWhen.some((c) => asked.has(c.question) && holds(answers[c.question], c.any));
    if (applies) asked.add(q.key);
  }
  return questions.filter((q) => asked.has(q.key));
}

export function isAnswered(answers: ProfileAnswers, key: string): boolean {
  return answers[key] !== undefined;
}

/** What is sent: the answers of the questions that are asked. An answer whose question is hidden now stays at home. */
export function answersToSend(
  questions: readonly ObligationQuestion[],
  answers: ProfileAnswers,
): Record<string, ProfileAnswer> {
  const sent: Record<string, ProfileAnswer> = {};
  for (const { key } of askedQuestions(questions, answers)) {
    const answer = answers[key];
    if (answer !== undefined) sent[key] = answer;
  }
  return sent;
}

/** The answers with one of them set, or taken back (undefined). */
export function withAnswer(
  answers: ProfileAnswers,
  key: string,
  answer: ProfileAnswer | undefined,
): ProfileAnswers {
  const rest = Object.fromEntries(Object.entries(answers).filter(([k]) => k !== key));
  return answer === undefined ? rest : { ...rest, [key]: answer };
}

/** The questions that still hold something open: asked, not optional, not answered. */
export function openQuestions(
  questions: readonly ObligationQuestion[],
  answers: ProfileAnswers,
): ObligationQuestion[] {
  return askedQuestions(questions, answers).filter(
    (q) => !q.optional && !isAnswered(answers, q.key),
  );
}

export interface ProfileProgress {
  answered: number;
  total: number;
}

/** How many of the asked questions are answered; the total grows and shrinks with the answers. */
export function profileProgress(
  questions: readonly ObligationQuestion[],
  answers: ProfileAnswers,
): ProfileProgress {
  const asked = askedQuestions(questions, answers).filter(
    (q) => !q.optional || isAnswered(answers, q.key),
  );
  return {
    answered: asked.filter((q) => isAnswered(answers, q.key)).length,
    total: asked.length,
  };
}

/** The question before or after [key] in the asked order; null at either end. */
export function neighbour(
  asked: readonly ObligationQuestion[],
  key: string,
  step: 1 | -1,
): string | null {
  const at = asked.findIndex((q) => q.key === key);
  return at < 0 ? null : (asked[at + step]?.key ?? null);
}

/** True when [question] is asked because of [key], directly or through another question. */
function followsFrom(
  question: ObligationQuestion,
  key: string,
  byKey: ReadonlyMap<string, ObligationQuestion>,
): boolean {
  return question.askWhen.some((c) => {
    if (c.question === key) return true;
    const parent = byKey.get(c.question);
    return parent !== undefined && followsFrom(parent, key, byKey);
  });
}

/** After one answer was changed from the result: the first open question it brought with it; null goes back to the result. */
export function openFollowUp(
  questions: readonly ObligationQuestion[],
  answers: ProfileAnswers,
  changed: string,
): string | null {
  const byKey = new Map(questions.map((q) => [q.key, q]));
  const next = askedQuestions(questions, answers).find(
    (q) => !isAnswered(answers, q.key) && followsFrom(q, changed, byKey),
  );
  return next?.key ?? null;
}

/**
 * The asked questions in groups for the wide page: a question and the ones that follow from it stand together. A
 * question starts a group of its own when nothing in the group before it is the reason it is asked.
 */
export function questionGroups(asked: readonly ObligationQuestion[]): ObligationQuestion[][] {
  const groups: ObligationQuestion[][] = [];
  for (const q of asked) {
    const last = groups[groups.length - 1];
    const belongs = last?.some((g) => q.askWhen.some((c) => c.question === g.key));
    if (last && belongs) last.push(q);
    else groups.push([q]);
  }
  return groups;
}

type DateInput = { ok: string } | { error: 'required' | 'not_a_date' };

/** Day, month and year as an ISO date in the years the engine takes. */
export function dateAnswer(raw: DateParts): DateInput {
  if (isEmptyInput(raw)) return { error: 'required' };
  const value = toAnswerValue({ key: 'date', type: 'DATE' } as never, raw);
  if (!('ok' in value) || typeof value.ok !== 'string') return { error: 'not_a_date' };
  const year = Number(value.ok.slice(0, 4));
  return year >= FIRST_YEAR && year <= LAST_YEAR ? { ok: value.ok } : { error: 'not_a_date' };
}

/** A stored ISO date as the three fields; empty fields when there is none. */
export function datePartsOf(answer: ProfileAnswer | undefined): DateParts {
  const m = typeof answer === 'string' ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(answer) : null;
  return { day: m?.[3] ?? '', month: m?.[2] ?? '', year: m?.[1] ?? '' };
}
