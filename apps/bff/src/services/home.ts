import type { FinishFilingClient } from '../clients/finishFiling.js';
import {
  type CaseSummary,
  type HomeView,
  type Outcome,
  type StageId,
  ok,
} from '../models/finish.js';
import { type HomeFacts, nextOf, stagesOf } from './homeStages.js';
import { returnsOf } from './homeReturns.js';
import type { Principal } from './finish.js';
import { missingEntries, toCase } from './finish.js';
import { asObject, attempt, failureOf, isSuccess } from './upstreamOutcome.js';

const STAGE_IDS: StageId[] = ['questions', 'documents', 'details', 'review', 'prepared'];

/**
 * The return of the latest tax year. A year may hold a filed return and its corrections (PV20): filing-service lists
 * the newest case of a year first, so the first one of the year that is not an abandoned correction is the one the
 * person works on.
 */
export function latestCase(raw: unknown): CaseSummary | null {
  return latestOf(casesOf(raw));
}

/** The cases filing-service listed, minus anything unreadable and abandoned corrections. */
export function casesOf(raw: unknown): CaseSummary[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map(toCase)
    .filter((c): c is CaseSummary => c !== null)
    .filter((c) => !(c.kind === 'corrective' && c.status === 'abandoned'));
}

function latestOf(cases: CaseSummary[]): CaseSummary | null {
  return cases.reduce<CaseSummary | null>(
    (best, c) => (best === null || c.taxYear > best.taxYear ? c : best),
    null,
  );
}

function progressOf(raw: unknown): { answered: number; total: number } {
  const p = asObject(raw);
  return {
    answered: typeof p.answered === 'number' ? p.answered : 0,
    total: typeof p.total === 'number' ? p.total : 0,
  };
}

/** The home screen: the stages, the state of each and one place to continue. Calculates nothing. */
export class HomeService {
  constructor(private filing: FinishFilingClient) {}

  async home(p: Principal): Promise<Outcome<HomeView>> {
    const list = await attempt(() => this.filing.listCases(p.token));
    if (!isSuccess(list)) return failureOf(list);
    const cases = casesOf(list.body);
    const theCase = latestOf(cases);
    if (!theCase) return ok(emptyHome());
    const [interview, missing, docs] = await Promise.all([
      attempt(() => this.filing.interview(p.token, theCase.id)),
      attempt(() => this.filing.missing(p.token, theCase.id)),
      attempt(() => this.filing.caseDocuments(p.token, theCase.id)),
    ]);
    for (const res of [interview, missing]) if (!isSuccess(res)) return failureOf(res);
    const step = asObject(asObject(interview.body).step);
    const facts: HomeFacts = {
      case: theCase,
      interview: { done: step.done === true, progress: progressOf(step.progress) },
      missing: missingEntries(asObject(missing.body).missing),
      // the documents list is a convenience: when it is down the stage still shows
      documentCount: isSuccess(docs) ? arrayLength(asObject(docs.body).documents) : 0,
    };
    return ok({
      case: theCase,
      stages: stagesOf(facts),
      progress: facts.interview.progress,
      missingCount: facts.missing.length,
      returns: returnsOf(cases, facts),
      next: nextOf(facts),
    });
  }
}

const arrayLength = (v: unknown) => (Array.isArray(v) ? v.length : 0);

function emptyHome(): HomeView {
  return {
    case: null,
    stages: STAGE_IDS.map((id) => ({ id, state: 'not_started' as const })),
    progress: null,
    missingCount: 0,
    returns: [],
    next: { screen: 'interview' },
  };
}
