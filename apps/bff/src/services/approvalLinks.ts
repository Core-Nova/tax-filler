import type {
  ApprovalBinding,
  FilingApprovalLinkClient,
  IdentityApprovalLinksClient,
} from '../clients/approvalLinks.js';
import type { FinishFilingClient } from '../clients/finishFiling.js';
import type { SubmissionClient } from '../clients/submission.js';
import { type Failure, type Outcome, ok } from '../models/finish.js';
import type { UpstreamResponse } from '../upstream.js';
import { preparationList } from './finish.js';
import { asObject, attempt, failureOf, isSuccess, passThrough } from './upstreamOutcome.js';

/** The acting context of a session, as the delegation service shows it (only what the link needs). */
export interface ActingLookup {
  current(
    sessionId: string,
  ): Promise<
    { kind: 'grant' | 'custody'; workspaceId: string | null; clientUserId: string } | undefined
  >;
}

/** Who sends a link: the person (flag targeting, own token for identity) and the custodian token of the case routes. */
export interface LinkSender {
  userId: string;
  roles: string[];
  ownToken: string;
  actingToken: string;
  sessionId: string;
}

/** What the page gets after the right code: the approval token (for the HttpOnly cookie only) and its end. */
export interface VerifiedLink {
  approvalToken: string;
  expiresAt: string;
}

export interface ApprovalLinkServiceDeps {
  identity: IdentityApprovalLinksClient;
  filing: FilingApprovalLinkClient;
  cases: FinishFilingClient;
  submission: SubmissionClient;
  acting: ActingLookup;
  /** Flag `accountant.client_approval_link` for the signed-in person. */
  enabled(userId: string, roles: string[]): Promise<boolean>;
}

const notFound: Failure = { ok: false, status: 404, code: 'not_found' };
const custodyRequired: Failure = { ok: false, status: 409, code: 'custody_required' };
const notAwaiting: Failure = { ok: false, status: 409, code: 'case_not_awaiting_approval' };

/** A refused link step: the failure and the numbers identity may add (`retryAfterSeconds` on 429, `attemptsLeft`). */
export type StepFailure = Failure & { attemptsLeft?: number };

/** Keeps the numbers a link step's refusal may carry (`retryAfterSeconds`, `attemptsLeft`); nothing else passes. */
function stepFailure(res: UpstreamResponse): StepFailure {
  const failure = failureOf(res);
  const body = asObject(res.body);
  const extra: Record<string, number> = {};
  for (const key of ['retryAfterSeconds', 'attemptsLeft'] as const) {
    const value = body[key];
    if (typeof value === 'number' && Number.isInteger(value) && value >= 0 && value < 100000)
      extra[key] = value;
  }
  return { ...failure, ...extra };
}

/**
 * Client approval by one-time link (AC07). The accountant, acting as custodian of a managed client, asks for a link bound
 * to the case's current preparation: the BFF reads the case (must be `awaiting_client_approval`) and its preparation with
 * the custodian token and asks identity-service, with the person's own token, to mail the link. The client's page then
 * runs identity's steps (open, code, verify) without any session; the approval token that `verify` returns goes into an
 * HttpOnly cookie and is sent to filing-service in its own header for the case read and the decision. No token, code,
 * reason or address is logged.
 */
export class ApprovalLinkService {
  constructor(private deps: ApprovalLinkServiceDeps) {}

  async send(sender: LinkSender, caseId: string): Promise<Outcome<unknown>> {
    if (!(await this.deps.enabled(sender.userId, sender.roles))) return notFound;
    const acting = await this.deps.acting.current(sender.sessionId);
    if (acting?.kind !== 'custody' || !acting.workspaceId) return custodyRequired;
    const binding = await this.bindingOf(sender.actingToken, caseId);
    if (!binding.ok) return binding;
    const res = await attempt(() =>
      this.deps.identity.issue(
        sender.ownToken,
        acting.workspaceId!,
        acting.clientUserId,
        binding.value,
      ),
    );
    return passThrough(res);
  }

  /** The links of the managed client of the acting session for this case, newest first (the accountant sees the state). */
  async list(sender: LinkSender, caseId: string): Promise<Outcome<unknown>> {
    if (!(await this.deps.enabled(sender.userId, sender.roles))) return notFound;
    const acting = await this.deps.acting.current(sender.sessionId);
    if (acting?.kind !== 'custody' || !acting.workspaceId) return custodyRequired;
    const res = await attempt(() =>
      this.deps.identity.list(sender.ownToken, acting.workspaceId!, acting.clientUserId),
    );
    if (!isSuccess(res)) return failureOf(res);
    const items = asObject(res.body).items;
    const ofCase = Array.isArray(items) ? items.filter((i) => asObject(i).caseId === caseId) : [];
    return ok({ items: ofCase });
  }

  async open(token: string): Promise<Outcome<unknown>> {
    const res = await attempt(() => this.deps.identity.step('open', { token }));
    return isSuccess(res) ? ok(res.body) : stepFailure(res);
  }

  async sendCode(token: string): Promise<Outcome<unknown>> {
    const res = await attempt(() => this.deps.identity.step('code', { token }));
    return isSuccess(res) ? ok(res.body, 202) : stepFailure(res);
  }

  async verify(token: string, code: string): Promise<Outcome<VerifiedLink>> {
    const res = await attempt(() => this.deps.identity.step('verify', { token, code }));
    if (!isSuccess(res)) return stepFailure(res);
    const body = asObject(res.body);
    if (typeof body.approvalToken !== 'string' || typeof body.expiresAt !== 'string') {
      return { ok: false, status: 502, code: 'upstream_error' };
    }
    return ok({ approvalToken: body.approvalToken, expiresAt: body.expiresAt });
  }

  async linkedCase(approvalToken: string): Promise<Outcome<unknown>> {
    return passThrough(await attempt(() => this.deps.filing.linkedCase(approvalToken)));
  }

  async decide(
    approvalToken: string,
    body: { decision: 'approve' | 'decline'; reason?: string | undefined },
  ): Promise<Outcome<unknown>> {
    return passThrough(await attempt(() => this.deps.filing.decide(approvalToken, body)));
  }

  /** The case's version (it must wait for the client) and the preparation of that version, if submission has one. */
  private async bindingOf(token: string, caseId: string): Promise<Outcome<ApprovalBinding>> {
    const res = await attempt(() => this.deps.cases.getCase(token, caseId));
    if (!isSuccess(res)) return failureOf(res);
    const found = asObject(res.body);
    if (found.status !== 'awaiting_client_approval' || typeof found.version !== 'number')
      return notAwaiting;
    const version = found.version;
    const prepared = await attempt(() => this.deps.submission.list(token, caseId));
    const preparation = isSuccess(prepared)
      ? preparationList(asObject(prepared.body).preparations).find((p) => p.caseVersion === version)
      : undefined;
    return ok({ caseId, caseVersion: version, preparationId: preparation?.id ?? null });
  }
}
