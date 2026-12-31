import type { RecordCall, RecordUpstream } from '../clients/records.js';
import {
  firmDoingOf,
  poaTodos,
  proposalTodos,
  questionnaireTodos,
  stepsOf,
  type JourneyView,
  type QuestionnaireState,
  type SignatureState,
} from '../models/journey.js';
import type { PortalTodo } from '../models/portal.js';
import { QUESTIONNAIRE_FLAG, type QuestionnaireProgress } from '../models/questionnaire.js';
import type { FirmService } from '../models/records.js';
import type { UpstreamResponse } from '../upstream.js';
import type { PortalCaller, PortalOutcome } from './portal.js';
import { returnParts } from './journeyReturn.js';
import { rankTodos, splitFirst } from './portalHomeRank.js';
import type { ReturnPortalService } from './returnPortal.js';
import type { Her } from './questionnaire.js';

/** Her questionnaire's progress (QuestionnaireService serves it: her own token, her firm case). */
export interface QuestionnaireProgressSource {
  progress(her: Her, year?: number): Promise<PortalOutcome<QuestionnaireProgress>>;
}

/** A flag for this person, read through the flag client. */
export type FlagCheck = (flag: string, userId: string, roles: string[]) => Promise<boolean>;

export interface JourneyOptions {
  timeoutMs: number;
  enabled: FlagCheck;
}

/** What the approval sends practice-service: her tick, her typed name, the hash she read and her address hash. */
export interface PoaApproval {
  consent: boolean;
  signerName: string;
  contentHash: string;
  ipHash: string;
}

const ok = (res: UpstreamResponse) => res.status >= 200 && res.status < 300;
/** A refusal that means "none for her" (a flag off, nothing sent): the part is empty, not failed. */
const refusal = (res: UpstreamResponse) =>
  res.status >= 400 && res.status < 500 && res.status !== 401;
const seg = encodeURIComponent;

type Part<T> = { ok: boolean; value: T };

/**
 * The individual client's journey in the portal (AF59): the stepper, the one thing to do first (ranked with the home's
 * rules) and what the firm is doing; her powers of attorney and their approval, and her consent to the firm's news
 * (practice-service decides each with her own token and its own flags). Nothing she typed is logged.
 */
export class JourneyService {
  constructor(
    private readonly upstream: RecordUpstream,
    private readonly questionnaire: QuestionnaireProgressSource,
    private readonly options: JourneyOptions,
    /** AF58, AF60: the return's documents, job and summary; without it those steps are `unavailable`. */
    private readonly returns?: ReturnPortalService,
  ) {}

  enabled(flag: string, userId: string, roles: string[]): Promise<boolean> {
    return this.options.enabled(flag, userId, roles);
  }

  private call(service: FirmService, token: string, call: Omit<RecordCall, 'timeoutMs'>) {
    return this.upstream.call(service, token, { ...call, timeoutMs: this.options.timeoutMs });
  }

  /** The powers of attorney sent to the client group (practice `GET /v1/portal/poas`, flag `portal.journey`). */
  poas(caller: PortalCaller, clientId: string): Promise<UpstreamResponse> {
    return this.call('practice', caller.token, {
      method: 'GET',
      path: `/v1/portal/poas?client=${seg(clientId)}`,
      headers: {},
    });
  }

  /** Approves the text of one power of attorney (practice `POST .../approve`; not a signature, V45). */
  approvePoa(caller: PortalCaller, id: string, approval: PoaApproval): Promise<UpstreamResponse> {
    return this.call('practice', caller.token, {
      method: 'POST',
      path: `/v1/portal/poas/${seg(id)}/approve`,
      headers: {},
      body: approval,
    });
  }

  /** Withdraws a power of attorney, at any time and without a reason. */
  withdrawPoa(caller: PortalCaller, id: string): Promise<UpstreamResponse> {
    return this.call('practice', caller.token, {
      method: 'POST',
      path: `/v1/portal/poas/${seg(id)}/withdraw`,
      headers: {},
    });
  }

  /** Her copy of the text she approved (plain text to save). */
  poaCopy(caller: PortalCaller, id: string): Promise<UpstreamResponse> {
    return this.call('practice', caller.token, {
      method: 'GET',
      path: `/v1/portal/poas/${seg(id)}/copy`,
      headers: {},
    });
  }

  /** Her last decision on the firm's news (practice `GET /v1/portal/news-consent`, flag `portal.self_signup`). */
  newsConsent(caller: PortalCaller, clientId: string): Promise<UpstreamResponse> {
    return this.call('practice', caller.token, {
      method: 'GET',
      path: `/v1/portal/news-consent?client=${seg(clientId)}`,
      headers: {},
    });
  }

  decideNewsConsent(
    caller: PortalCaller,
    clientId: string,
    decision: 'given' | 'withdrawn',
  ): Promise<UpstreamResponse> {
    return this.call('practice', caller.token, {
      method: 'PUT',
      path: `/v1/portal/news-consent?client=${seg(clientId)}`,
      headers: {},
      body: { decision },
    });
  }

  /** The journey of one client group; each part read on its own, a failed one named in `partial`. */
  async journey(
    caller: PortalCaller,
    target: { clientId: string; year?: number | undefined; roles: string[] },
  ): Promise<JourneyView> {
    const { clientId } = target;
    const [questionnaire, signatures] = await Promise.all([
      this.questionnaireState(caller, target),
      this.signatureState(caller, clientId),
    ]);
    const later = await returnParts(this.returns, {
      caller,
      clientId,
      roles: target.roles,
      questionnaire: questionnaire.value,
      enabled: this.options.enabled,
    });
    const todos: PortalTodo[] = [
      ...questionnaireTodos(questionnaire.value, clientId, caller.language),
      ...signatures.value.open,
      ...later.todos,
    ];
    const ranked = splitFirst(rankTodos(todos));
    const partial = [
      ...(questionnaire.ok ? [] : ['questionnaire']),
      ...(signatures.ok ? [] : ['signatures']),
      ...later.partial,
    ];
    const view: JourneyView = {
      clientId,
      taxYear:
        questionnaire.value.kind === 'progress' ? questionnaire.value.progress.taxYear : null,
      steps: stepsOf(questionnaire.value, signatures.value, later),
      waiting: ranked.waiting,
      firmDoing: firmDoingOf(questionnaire.value, caller.language),
    };
    if (ranked.first) view.first = ranked.first;
    if (partial.length > 0) view.partial = partial;
    return view;
  }

  /** Her questionnaire: `unavailable` while `portal.questionnaire` is off for her or filing-service refuses it. */
  private async questionnaireState(
    caller: PortalCaller,
    target: { clientId: string; year?: number | undefined; roles: string[] },
  ): Promise<Part<QuestionnaireState>> {
    const unavailable: QuestionnaireState = { kind: 'unavailable' };
    try {
      if (!(await this.enabled(QUESTIONNAIRE_FLAG, caller.claims.accountId, target.roles))) {
        return { ok: true, value: unavailable };
      }
      const her = { token: caller.token, firmId: caller.claims.firmId, clientId: target.clientId };
      const outcome = await this.questionnaire.progress(her, target.year);
      if (outcome.ok) return { ok: true, value: { kind: 'progress', progress: outcome.value } };
      const code = (outcome.response.body as { code?: unknown } | undefined)?.code;
      if (code === 'questionnaire_not_started') return { ok: true, value: { kind: 'not_started' } };
      return { ok: refusal(outcome.response), value: unavailable };
    } catch {
      return { ok: false, value: unavailable };
    }
  }

  private async signatureState(
    caller: PortalCaller,
    clientId: string,
  ): Promise<Part<SignatureState>> {
    const [proposals, poas] = await Promise.all([
      this.read(caller, `/v1/portal/clients/${seg(clientId)}/proposals`),
      this.read(caller, `/v1/portal/poas?client=${seg(clientId)}`),
    ]);
    const fromProposals = proposalTodos(proposals.body, caller.language);
    const fromPoas = poaTodos(poas.body, caller.language);
    return {
      ok: proposals.ok && poas.ok,
      value: {
        available: proposals.answered || poas.answered,
        open: [...fromPoas.open, ...fromProposals.open],
        signed: fromProposals.signed || fromPoas.signed,
      },
    };
  }

  /** One practice read: its body when it answered 2xx; `ok` false only when it failed (not when refused). */
  private async read(
    caller: PortalCaller,
    path: string,
  ): Promise<{ ok: boolean; answered: boolean; body: unknown }> {
    try {
      const res = await this.call('practice', caller.token, { method: 'GET', path, headers: {} });
      if (ok(res)) return { ok: true, answered: true, body: res.body };
      return { ok: refusal(res), answered: false, body: undefined };
    } catch {
      return { ok: false, answered: false, body: undefined };
    }
  }
}
