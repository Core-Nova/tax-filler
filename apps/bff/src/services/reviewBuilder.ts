import type {
  CaseSummary,
  Computation,
  Issue,
  MissingEntry,
  Localized,
  Preparation,
  SavedOutcome,
} from '../models/finish.js';
import type {
  NotIncluded,
  ReviewCard,
  ReviewLine,
  ReviewResult,
  ReviewWarning,
} from '../models/review.js';
import { type RefContext, targetOfRefs } from './editTargets.js';

/** Statuses in which the return can still be prepared (again). */
const PREPARABLE = new Set(['in_progress', 'ready_for_review', 'prepared']);

const RELIEFS_TITLE = { bg: 'Облекчения', en: 'Reliefs' };
const TAX_TITLE = { bg: 'Данък', en: 'Tax' };
const INCOME_TITLE = { bg: 'Доходи', en: 'Income' };
/** Titles the BFF fixes for categories whose engine label is not a card title; others use the engine's label. */
const CATEGORY_TITLES: Record<string, { bg: string; en: string }> = {
  TRANSFER: { bg: 'Продажби', en: 'Sales' },
};

export interface ReviewInput {
  case: CaseSummary;
  computation: Computation;
  missing: MissingEntry[];
  preparations: Preparation[];
  docTypeById: Map<string, string>;
  /** The stop screen the interview ended in, when it did. */
  outcome?: SavedOutcome | null;
  /** Title of that outcome when the engine still returns it (best effort). */
  outcomeTitle?: Localized | null;
}

/** A handoff outcome is "not included in this return"; the other reasons end the return before the review. */
export function notIncludedOf(
  outcome: SavedOutcome | null | undefined,
  title: Localized | null | undefined,
): NotIncluded[] {
  if (outcome?.reason !== 'handoff') return [];
  return [
    {
      outcomeKey: outcome.key,
      reason: 'handoff',
      title: title ?? null,
      edit: outcome.questionKey ? { screen: 'interview', key: outcome.questionKey } : null,
    },
  ];
}

/**
 * Amounts are the engine's decimal strings. The sign is read from the text, the absolute value is the
 * text without its minus; nothing is parsed to a number.
 */
export function resultOf(computation: Computation): ReviewResult {
  const raw = computation.tax.result;
  const zero = /^-?0+(\.0*)?$/.test(raw);
  const kind = zero ? 'zero' : raw.startsWith('-') ? 'refund' : 'pay';
  return {
    kind,
    amount: raw.startsWith('-') ? raw.slice(1) : raw,
    discount: computation.tax.discount,
  };
}

function refContext(input: ReviewInput): RefContext {
  const incomeRefs = new Map<string, string[]>();
  for (const income of input.computation.incomes ?? [])
    incomeRefs.set(income.id, income.refs ?? []);
  return { incomeRefs, docTypeById: input.docTypeById };
}

function lineOf(step: NonNullable<Computation['steps']>[number], ctx: RefContext): ReviewLine {
  return {
    code: step.id,
    label: step.label,
    value: step.value,
    edit: targetOfRefs(step.refs, ctx, false),
  };
}

/** One card per income category present, in the order the engine lists the incomes. */
function incomeCards(computation: Computation, ctx: RefContext): ReviewCard[] {
  const steps = new Map((computation.steps ?? []).map((s) => [s.id, s]));
  const cards = new Map<string, ReviewCard>();
  for (const income of computation.incomes ?? []) {
    const step = steps.get(`income.${income.id}`);
    if (!step) continue;
    const id = `income.${income.category}`;
    const title = CATEGORY_TITLES[income.category] ?? step.label ?? INCOME_TITLE;
    const card: ReviewCard = cards.get(id) ?? { id, title, lines: [] };
    card.lines.push(lineOf(step, ctx));
    cards.set(id, card);
  }
  return [...cards.values()];
}

/** Income cards, then reliefs, then tax: every other step of the engine, in its order. */
export function cardsOf(computation: Computation, ctx: RefContext): ReviewCard[] {
  const steps = computation.steps ?? [];
  const cards = incomeCards(computation, ctx);
  const reliefs = steps.filter((s) => s.id.startsWith('relief.')).map((s) => lineOf(s, ctx));
  if (reliefs.length > 0) cards.push({ id: 'reliefs', title: RELIEFS_TITLE, lines: reliefs });
  const tax = steps
    .filter((s) => !s.id.startsWith('income.') && !s.id.startsWith('relief.'))
    .map((s) => lineOf(s, ctx));
  if (tax.length > 0) cards.push({ id: 'tax', title: TAX_TITLE, lines: tax });
  return cards;
}

export function warningsOf(issues: Issue[], ctx: RefContext): ReviewWarning[] {
  return issues.map((issue) => ({
    code: issue.code,
    severity: issue.severity,
    text: issue.text,
    ackRequired: issue.severity === 'WARNING',
    blocking: issue.severity === 'ERROR',
    edit: targetOfRefs(issue.refs, ctx, true),
  }));
}

/** The newest preparation of this case version; every other one goes to `previous`. */
export function splitPreparations(
  preparations: Preparation[],
  version: number,
): { current: Preparation | null; previous: Preparation[] } {
  const current = preparations.find((p) => p.caseVersion === version) ?? null;
  return { current, previous: preparations.filter((p) => p !== current) };
}

export function buildReview(input: ReviewInput) {
  const ctx = refContext(input);
  const issues = input.computation.issues ?? [];
  const { current, previous } = splitPreparations(input.preparations, input.case.version);
  return {
    case: input.case,
    result: resultOf(input.computation),
    cards: cardsOf(input.computation, ctx),
    warnings: warningsOf(issues, ctx),
    verify: input.computation.verify ?? [],
    notIncluded: notIncludedOf(input.outcome, input.outcomeTitle),
    missingCount: input.missing.length,
    canPrepare:
      input.missing.length === 0 &&
      !issues.some((i) => i.severity === 'ERROR') &&
      PREPARABLE.has(input.case.status),
    preparation: current,
    previousPreparations: previous,
  };
}
