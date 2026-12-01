import type { FinishFilingClient } from '../clients/finishFiling.js';
import type { SubmissionClient } from '../clients/submission.js';
import {
  type CaseSummary,
  type Computation,
  type Failure,
  type Issue,
  type Outcome,
  type Preparation,
  ok,
} from '../models/finish.js';
import { type Principal, toCase, toPreparation } from './finish.js';
import { asObject, attempt, failureOf, isSuccess } from './upstreamOutcome.js';

export interface PrepareResult {
  case: CaseSummary;
  preparation: Preparation;
}

const fail = (status: number, code: string, extra: Partial<Failure> = {}): Failure => ({
  ok: false,
  status,
  code,
  ...extra,
});

/**
 * Statuses a prepare leaves as they are: already prepared, or with the client for approval or approved (PV11), where
 * a PDF of the same version is still wanted and filing-service has no move to `prepared`.
 */
const KEEPS_STATUS = ['prepared', 'awaiting_client_approval', 'approved'];

/** The case version from an `If-Match` value such as `"7"`. */
export function versionOf(ifMatch: string | undefined): number | null {
  const m = /^(?:W\/)?"?(\d{1,9})"?$/.exec(ifMatch?.trim() ?? '');
  return m ? Number(m[1]) : null;
}

/** Key a repeat of the same prepare call sends again: one preparation per case and version. */
export function idempotencyKey(caseId: string, version: number): string {
  return `prepare-${caseId}-${version}`;
}

/** What stops a prepare because of the computation's own issues, or null when nothing does. */
export function issueFailure(issues: Issue[], acknowledged: string[]): Failure | null {
  const errors = issues.filter((i) => i.severity === 'ERROR');
  if (errors.length > 0) {
    return fail(422, 'computation_has_errors', {
      errors: errors.map((i) => ({ field: 'computation', code: i.code })),
    });
  }
  const acked = new Set(acknowledged);
  const open = [
    ...new Set(issues.filter((i) => i.severity === 'WARNING').map((i) => i.code)),
  ].filter((code) => !acked.has(code));
  return open.length > 0 ? fail(409, 'warnings_not_acknowledged', { codes: open }) : null;
}

/**
 * Prepares the return from the version the person reviewed. Every service authorizes for itself on
 * the user's token; this class only keeps the order of the calls (contracts/openapi/bff.yaml, prepare).
 */
export class PrepareService {
  constructor(
    private filing: FinishFilingClient,
    private submission: SubmissionClient,
  ) {}

  async prepare(
    p: Principal,
    caseId: string,
    ifMatch: string | undefined,
    acknowledged: string[],
  ): Promise<Outcome<PrepareResult>> {
    const version = versionOf(ifMatch);
    if (version === null) return fail(400, 'validation_failed');
    const checked = await this.check(p, caseId, version, acknowledged);
    if (!checked.ok) return checked;
    const { theCase } = checked.value;

    if (theCase.status === 'abandoned') return fail(409, 'illegal_transition');
    if (theCase.status === 'in_progress') {
      const step = await this.transition(p, caseId, 'ready_for_review', version);
      if (!step.ok) return step;
    }
    const created = await attempt(() =>
      this.submission.create(
        p.token,
        { caseId, caseVersion: version },
        idempotencyKey(caseId, version),
      ),
    );
    const preparation = isSuccess(created) ? toPreparation(created.body) : null;
    if (!preparation)
      return failureOf(isSuccess(created) ? { status: 502, body: undefined } : created);

    let finalCase: CaseSummary = theCase;
    if (!KEEPS_STATUS.includes(theCase.status)) {
      const step = await this.transition(p, caseId, 'prepared', version);
      if (!step.ok) return step;
      finalCase = step.value ?? { ...theCase, status: 'prepared' };
    }
    return ok({ case: finalCase, preparation }, created.status);
  }

  /** Steps 1 and 2: the reviewed version is still the current one and nothing blocks. */
  private async check(
    p: Principal,
    caseId: string,
    version: number,
    acknowledged: string[],
  ): Promise<Outcome<{ theCase: CaseSummary }>> {
    const [caseRes, compRes] = await Promise.all([
      attempt(() => this.filing.getCase(p.token, caseId)),
      attempt(() => this.filing.computation(p.token, caseId)),
    ]);
    if (!isSuccess(caseRes)) return failureOf(caseRes);
    if (!isSuccess(compRes)) return failureOf(compRes);
    const theCase = toCase(caseRes.body);
    const comp = asObject(compRes.body);
    const computation = comp.computation as Computation | undefined;
    if (!theCase || !computation) return failureOf({ status: 502, body: undefined });
    if (theCase.version !== version || comp.caseVersion !== version)
      return fail(409, 'case_changed');
    const blocked = issueFailure(computation.issues ?? [], acknowledged);
    return blocked ?? ok({ theCase });
  }

  /** A transition keeps the version; the answer carries the case when filing sends it. */
  private async transition(
    p: Principal,
    caseId: string,
    to: string,
    version: number,
  ): Promise<Outcome<CaseSummary | null>> {
    const res = await attempt(() => this.filing.transition(p.token, caseId, to, `"${version}"`));
    if (!isSuccess(res)) return failureOf(res);
    const body = asObject(res.body);
    return ok(toCase(body.case) ?? toCase(body));
  }
}
