import type { JourneyStep, QuestionnaireState } from '../models/journey.js';
import type { PortalTodo } from '../models/portal.js';
import type { FirmCase } from '../models/questionnaire.js';
import {
  RETURN_DOCUMENTS_FLAG,
  RETURN_SUMMARY_FLAG,
  approveTodo,
  documentStep,
  documentTodos,
  paymentStep,
  returnJobView,
  returnRequestOf,
  returnStep,
} from '../models/returnDocs.js';
import type { PortalCaller } from './portal.js';
import type { ReturnPortalService } from './returnPortal.js';

type StepState = JourneyStep['state'];

/** The journey's documents, return and payment steps, with their to-dos and the parts that did not answer. */
export interface ReturnParts {
  documents: StepState;
  ret: StepState;
  payment: StepState;
  todos: PortalTodo[];
  partial: string[];
}

export interface ReturnPartsInput {
  caller: PortalCaller;
  clientId: string;
  roles: string[];
  questionnaire: QuestionnaireState;
  enabled: (flag: string, userId: string, roles: string[]) => Promise<boolean>;
}

const UNAVAILABLE: ReturnParts = {
  documents: 'unavailable',
  ret: 'unavailable',
  payment: 'unavailable',
  todos: [],
  partial: [],
};

/** Her firm case as the return reads it, from the questionnaire's progress (no country: no payment details needed). */
function caseOfProgress(state: QuestionnaireState): FirmCase | undefined {
  if (state.kind !== 'progress') return undefined;
  const { progress } = state;
  return {
    id: progress.caseId,
    taxYear: progress.taxYear,
    status: progress.status,
    version: progress.version,
    currency: null,
    country: null,
  };
}

async function documentPart(
  returns: ReturnPortalService,
  input: ReturnPartsInput,
  found: FirmCase | undefined,
): Promise<Pick<ReturnParts, 'documents' | 'todos' | 'partial'>> {
  try {
    const res = await returns.requests(input.caller);
    if (res.status < 200 || res.status >= 300) {
      return {
        documents: 'unavailable',
        todos: [],
        partial: res.status >= 500 ? ['documents'] : [],
      };
    }
    const request = returnRequestOf(res.body, input.clientId, found?.id);
    return { documents: documentStep(request), todos: documentTodos(request), partial: [] };
  } catch {
    return { documents: 'unavailable', todos: [], partial: ['documents'] };
  }
}

async function returnPart(
  returns: ReturnPortalService,
  input: ReturnPartsInput,
  found: FirmCase | undefined,
): Promise<Pick<ReturnParts, 'ret' | 'payment' | 'todos' | 'partial'>> {
  if (!found) return { ret: 'waiting', payment: 'todo', todos: [], partial: [] };
  const job = await returns.job(input.caller, input.clientId, found);
  if (job.failed)
    return { ret: 'unavailable', payment: 'unavailable', todos: [], partial: ['return'] };
  const view = job.body ? returnJobView(job.body) : undefined;
  const summary = view?.status === 'filed' ? await returns.summary(input.caller, found) : undefined;
  return {
    ret: returnStep(view),
    payment: paymentStep(view, summary?.body),
    todos: view ? approveTodo(found.id, view, input.caller.language) : [],
    partial: summary?.failed ? ['return'] : [],
  };
}

/**
 * The documents step (flag `portal.return_documents`: work-service's return request of her case) and the return and
 * payment steps (flag `portal.return_summary`: the job of her case, its summary once filed). A flag off is `unavailable`.
 */
export async function returnParts(
  returns: ReturnPortalService | undefined,
  input: ReturnPartsInput,
): Promise<ReturnParts> {
  if (!returns) return UNAVAILABLE;
  const userId = input.caller.claims.accountId;
  const [documentsOn, summaryOn] = await Promise.all([
    input.enabled(RETURN_DOCUMENTS_FLAG, userId, input.roles),
    input.enabled(RETURN_SUMMARY_FLAG, userId, input.roles),
  ]);
  const found = caseOfProgress(input.questionnaire);
  const [documents, ret] = await Promise.all([
    documentsOn ? documentPart(returns, input, found) : undefined,
    summaryOn ? returnPart(returns, input, found) : undefined,
  ]);
  return {
    documents: documents?.documents ?? 'unavailable',
    ret: ret?.ret ?? 'unavailable',
    payment: ret?.payment ?? 'unavailable',
    todos: [...(documents?.todos ?? []), ...(ret?.todos ?? [])],
    partial: [...(documents?.partial ?? []), ...(ret?.partial ?? [])],
  };
}
