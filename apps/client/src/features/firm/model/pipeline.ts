import type { PanelProblem } from '../../records';
import { conflictMessage } from '../../records';
import type { RecordAction, RecordEnvelope } from '@taxfiller/api-types';

/** The columns of the board: the job states of work-service in the order work moves through them. */
export const JOB_STATUSES = [
  'waiting',
  'in_progress',
  'review',
  'client_approval',
  'ready_to_file',
  'filed',
  'invoiced',
] as const;

export type JobStatus = (typeof JOB_STATUSES)[number];

export interface BoardFilters {
  /** A service key (`vat`), or null for all. */
  service: string | null;
  /** `me`, a member id, or null for everyone. */
  assignee: string | null;
  /** A client id, or null for all. */
  client: string | null;
}

export const NO_FILTERS: BoardFilters = { service: null, assignee: null, client: null };

export interface BoardColumn {
  status: JobStatus;
  jobs: RecordEnvelope[];
}

function serviceOf(job: RecordEnvelope): string | undefined {
  const key = job.data.serviceKey;
  return typeof key === 'string' && key !== '' ? key : undefined;
}

/** The jobs in their columns; the service filter is applied here, assignee and client are asked of the server. */
export function boardColumns(jobs: RecordEnvelope[], filters: BoardFilters): BoardColumn[] {
  const shown = filters.service ? jobs.filter((job) => serviceOf(job) === filters.service) : jobs;
  return JOB_STATUSES.map((status) => ({
    status,
    jobs: shown.filter((job) => job.status.key === status),
  }));
}

/** The service keys the loaded jobs have, sorted: the choices of the service filter. */
export function serviceKeys(jobs: RecordEnvelope[]): string[] {
  const keys = new Set(jobs.map(serviceOf).filter((key): key is string => key !== undefined));
  return [...keys].sort();
}

/** The transition that takes this job to `to`, when its server-sent actions offer one. */
export function moveAction(job: RecordEnvelope, to: string): RecordAction | undefined {
  return job.actions.find((a) => a.kind === 'transition' && (a.to ?? a.key) === to);
}

/** The moves the job's own actions offer, as targets for the "Move to" buttons. */
export function moveTargets(job: RecordEnvelope): RecordAction[] {
  return job.actions.filter((a) => a.kind === 'transition' && a.to !== undefined);
}

/** Inputs a move may leave empty; the others make it a move for the job screen (`file` asks for the NRA number). */
const OPTIONAL_INPUT = ['comment', 'reviewerId'];

/** True when the move needs something typed that the board cannot ask: it opens the job instead. */
export function needsJobScreen(action: RecordAction): boolean {
  return (action.input ?? []).some((key) => !OPTIONAL_INPUT.includes(key));
}

/** The 403 codes of work-service's guards that have their own text (AF33 adds the authorities register's). */
const GUARD_CODES = ['reviewer_must_differ', 'filer_not_authorised'] as const;

/** The text key for a refused move: the guard of work-service, the record pattern's conflicts, or a generic line. */
export function guardKey(problem: PanelProblem): { key: string; reload: boolean } {
  if (problem.status === 403) {
    const own = GUARD_CODES.find((code) => code === problem.code);
    return { key: own ? `firm.guard.${own}` : 'firm.guard.forbidden', reload: false };
  }
  // AF33: practice-service could not say who may file (`file` with firm.filer_check on)
  if (problem.status === 503 && problem.code === 'filers_unavailable') {
    return { key: 'firm.guard.filers_unavailable', reload: false };
  }
  if (problem.code === 'clearance_required') {
    return { key: 'firm.clearance.required', reload: false };
  }
  if (problem.code === 'firm_details_incomplete') {
    return { key: 'firm.legal.incomplete', reload: false };
  }
  if (problem.status === 409 || problem.status === 428) return conflictMessage(problem);
  return { key: 'firm.guard.failed', reload: false };
}

/** What an automation shows on a line: its name, the event it waits for and the command it issues. */
export function automationLine(rule: RecordEnvelope): {
  name: string;
  event: string;
  command: string;
  statusLabel: string;
} {
  const data = rule.data as {
    name?: string;
    trigger?: { event?: string };
    action?: { command?: string };
  };
  return {
    name: data.name ?? rule.id.slice(0, 8),
    event: data.trigger?.event ?? '',
    command: data.action?.command ?? '',
    statusLabel: rule.status.label ?? rule.status.key,
  };
}
