import type {
  CaseSummary,
  HomeNext,
  HomeView,
  MissingEntry,
  StageId,
  StageState,
} from '../models/finish.js';
import { targetOfMissing } from './editTargets.js';

/** Statuses from "prepared" onward: the return has been prepared (or is further along). */
const PREPARED_OR_LATER = new Set([
  'prepared',
  'awaiting_client_approval',
  'approved',
  'filing',
  'filed',
  'closed',
]);

export interface HomeFacts {
  case: CaseSummary;
  /** `step.done` and `step.progress` of the interview. */
  interview: { done: boolean; progress: { answered: number; total: number } };
  missing: MissingEntry[];
  /** How many documents the person has added or typed in so far (0 when unknown). */
  documentCount: number;
}

const state = (done: boolean, started: boolean): StageState =>
  done ? 'done' : started ? 'in_progress' : 'not_started';

/** How many missing entries are of one kind. */
function countOf(missing: MissingEntry[], kind: MissingEntry['kind']): number {
  return missing.filter((m) => m.kind === kind).length;
}

/**
 * The five stages and their state, only from what the services already report: no tax rule and no
 * amount is looked at. "Done" for documents and details needs the questions finished, because the
 * list of what is needed is only known from the answers.
 */
export function stagesOf(f: HomeFacts): HomeView['stages'] {
  const questionsDone = f.interview.done;
  const prepared = PREPARED_OR_LATER.has(f.case.status);
  const docsMissing = countOf(f.missing, 'DOCUMENT');
  const detailsMissing = countOf(f.missing, 'DETAIL');
  const states: Record<StageId, StageState> = {
    questions: state(questionsDone, f.interview.progress.answered > 0),
    documents: state(questionsDone && docsMissing === 0, f.documentCount > 0 || questionsDone),
    details: state(questionsDone && detailsMissing === 0, questionsDone),
    review: prepared ? 'done' : state(false, questionsDone && f.missing.length === 0),
    prepared: prepared ? 'done' : 'not_started',
  };
  const order: StageId[] = ['questions', 'documents', 'details', 'review', 'prepared'];
  return order.map((id) => ({ id, state: states[id] }));
}

/** One "Continue" target: open questions first, then the first missing thing, then the review. */
export function nextOf(f: HomeFacts): HomeNext {
  if (!f.interview.done) return { screen: 'interview' };
  const first = f.missing[0];
  if (first) {
    const target = targetOfMissing(first);
    return { screen: target.screen, key: target.key };
  }
  return { screen: PREPARED_OR_LATER.has(f.case.status) ? 'prepared' : 'review' };
}
