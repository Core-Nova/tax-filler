import type { RecordCall, RecordUpstream } from '../clients/records.js';
import {
  NOT_FOUND,
  NOT_STARTED,
  accountsOf,
  firmCaseOf,
  liveFirmGrants,
  progressOf,
  reviewOf,
  type FirmCase,
  type QuestionnaireProgress,
  type QuestionnaireReview,
} from '../models/questionnaire.js';
import type { FirmService } from '../models/records.js';
import type { UpstreamResponse } from '../upstream.js';
import type { PortalOutcome } from './portal.js';

/** The token exchange under a grant (identity's token endpoint, RFC 8693); `HttpIdentityDelegationClient` serves it. */
export interface GrantExchange {
  exchange(subjectToken: string, grantId: string): Promise<UpstreamResponse>;
}

export interface QuestionnaireOptions {
  /** Flag `portal.questionnaire` for this person (off: every route is 404). */
  enabled: (userId: string, roles: string[]) => Promise<boolean>;
  now?: () => number;
}

/** She, in the portal: her own token, the firm of her token and the client group she fills it for. */
export interface Her {
  token: string;
  firmId: string;
  clientId: string;
}

/** A firm member on the client page: the member's own token and firm (token `ws`). */
export interface Member {
  token: string;
  firmId: string;
}

/** What she asks to start: the tax year and, when she names one, the country. */
export interface Opening {
  year: number;
  country?: string | undefined;
}

type Row = Record<string, unknown>;
type Found = { ok: true; value: FirmCase } | { ok: false; response: UpstreamResponse };

const isRow = (value: unknown): value is Row => typeof value === 'object' && value !== null;
const ok = (res: UpstreamResponse) => res.status >= 200 && res.status < 300;
const seg = encodeURIComponent;

/** A problem the BFF answers itself, in the shape `passThrough` relays unchanged. */
function ownProblem(status: number, code: string): UpstreamResponse {
  return {
    status,
    body: { type: `https://taxfiller.example/problems/${code}`, title: 'Not found', status, code },
  };
}

/** identity's refusal of a grant to a firm she is no portal contact of (not a deny reason of the permission check). */
const notAContact = (res: UpstreamResponse) =>
  res.status === 403 && isRow(res.body) && res.body.code === 'not_a_contact';

const get = (path: string): RecordCall => ({ method: 'GET', path, headers: {} });

/**
 * What the firm needs under her grant: read her answers and documents and prepare the return (AF57). Not `case:write`:
 * the answers are hers until the firm sends the return back to her.
 */
const FIRM_GRANT_SCOPES = ['case:read', 'documents:read', 'filing:prepare'] as const;

/**
 * The questionnaire of a firm's private client (AF57). In the portal every call carries her own token; on the firm side
 * the member's token only reads practice and identity, and her case is read with the token exchanged under her firm
 * grant, never with the member's own. Values pass through and are never logged.
 */
export class QuestionnaireService {
  private readonly now: () => number;

  constructor(
    private readonly upstream: RecordUpstream,
    private readonly grants: GrantExchange,
    private readonly options: QuestionnaireOptions,
  ) {
    this.now = options.now ?? Date.now;
  }

  enabled(userId: string, roles: string[]): Promise<boolean> {
    return this.options.enabled(userId, roles);
  }

  /**
   * Gives the firm her grant for the year (identity `POST /v1/delegations/firm`, her own token; 200 when a live one
   * already covers it), then opens her case for the firm (filing `POST /v1/cases/firm-client`), 201; her existing one
   * (409 `case_exists`) is read and answered 200, so a second tap changes nothing. A missing country is the pack
   * registry's default. A refused grant is the answer and no case is opened: identity's 403 `not_a_contact` (her
   * contact of the firm ended) is 404 `not_found`, as for anything she may not know exists; 404 while the flag is off.
   */
  async start(her: Her, opening: Opening): Promise<UpstreamResponse> {
    const country = opening.country ?? (await this.defaultCountry(her.token));
    if (!country) return ownProblem(503, 'engine_unavailable');
    const grant = await this.call('identity', her.token, {
      method: 'POST',
      path: '/v1/delegations/firm',
      headers: {},
      body: { firmId: her.firmId, taxYear: opening.year, country, scopes: [...FIRM_GRANT_SCOPES] },
    });
    if (!ok(grant)) return notAContact(grant) ? ownProblem(404, 'not_found') : grant;
    const res = await this.call('filing', her.token, {
      method: 'POST',
      path: '/v1/cases/firm-client',
      headers: {},
      body: { taxYear: opening.year, country, firmId: her.firmId, clientId: her.clientId },
    });
    const body = isRow(res.body) ? res.body : {};
    if (res.status !== 409 || body.code !== 'case_exists' || typeof body.caseId !== 'string')
      return res;
    const existing = await this.call('filing', her.token, get(`/v1/cases/${seg(body.caseId)}`));
    return ok(existing) ? { status: 200, body: existing.body } : existing;
  }

  /** The current question (or the one at `at`) of her case: filing's interview answer, unchanged. */
  async interview(her: Her, year?: number, at?: string): Promise<UpstreamResponse> {
    const found = await this.caseOf(her.token, her, year);
    if (!found.ok) return found.response;
    const query = at ? `?at=${seg(at)}` : '';
    return this.call(
      'filing',
      her.token,
      get(`/v1/cases/${seg(found.value.id)}/interview${query}`),
    );
  }

  /** Saves one answer with `If-Match`; filing decides the lock (409 `answers_locked` with `reason`). */
  async answer(
    her: Her,
    target: { year?: number | undefined; key: string; ifMatch?: string | undefined },
    value: unknown,
  ): Promise<UpstreamResponse> {
    const found = await this.caseOf(her.token, her, target.year);
    if (!found.ok) return found.response;
    return this.call('filing', her.token, {
      method: 'PUT',
      path: `/v1/cases/${seg(found.value.id)}/answers/${seg(target.key)}`,
      headers: target.ifMatch ? { 'if-match': target.ifMatch } : {},
      body: { value },
    });
  }

  async progress(her: Her, year?: number): Promise<PortalOutcome<QuestionnaireProgress>> {
    const found = await this.caseOf(her.token, her, year);
    if (!found.ok) return found;
    return this.progressOfCase(her.token, found.value);
  }

  async review(her: Her, year?: number): Promise<PortalOutcome<QuestionnaireReview>> {
    const found = await this.caseOf(her.token, her, year);
    if (!found.ok) return found;
    return this.reviewOfCase(her.token, found.value);
  }

  /** Sends the questionnaire to the firm: filing `POST /v1/cases/{id}/submit`, 204. */
  async submit(her: Her, year?: number): Promise<UpstreamResponse> {
    const found = await this.caseOf(her.token, her, year);
    if (!found.ok) return found.response;
    return this.call('filing', her.token, {
      method: 'POST',
      path: `/v1/cases/${seg(found.value.id)}/submit`,
      headers: {},
    });
  }

  /**
   * The firm's read of one client's questionnaire: the client (practice decides `client.read`), its contacts' accounts,
   * a live firm grant one of them gave, then her case read with the exchanged token only. No grant or case: 404.
   */
  async forFirm(member: Member, clientId: string): Promise<PortalOutcome<QuestionnaireReview>> {
    const client = await this.call('practice', member.token, get(`/v1/clients/${seg(clientId)}`));
    if (!ok(client)) return { ok: false, response: client };
    const access = await this.call(
      'practice',
      member.token,
      get(`/v1/portal-access?client=${seg(clientId)}&limit=100`),
    );
    if (!ok(access)) return { ok: false, response: access };
    const accounts = accountsOf(access.body);
    if (accounts.length === 0) return { ok: false, response: ownProblem(404, NOT_FOUND) };
    const held = await this.call('identity', member.token, get('/v1/delegations'));
    if (!ok(held)) return { ok: false, response: held };
    const grantIds = liveFirmGrants(held.body, {
      firmId: member.firmId,
      accounts,
      now: this.now(),
    });
    for (const grantId of grantIds) {
      const read = await this.readUnderGrant(member, clientId, grantId);
      if (read) return read;
    }
    return { ok: false, response: ownProblem(404, NOT_FOUND) };
  }

  /** One grant: the exchanged token and her case of this client; undefined when the grant gives none. */
  private async readUnderGrant(
    member: Member,
    clientId: string,
    grantId: string,
  ): Promise<PortalOutcome<QuestionnaireReview> | undefined> {
    const exchanged = await this.grants.exchange(member.token, grantId);
    if (exchanged.status >= 500) return { ok: false, response: { status: 502, body: undefined } };
    const token = isRow(exchanged.body) ? exchanged.body.access_token : undefined;
    if (exchanged.status !== 200 || typeof token !== 'string') return undefined;
    const found = await this.caseOf(token, { firmId: member.firmId, clientId });
    if (!found.ok) return found.response.status === 404 ? undefined : found;
    return this.reviewOfCase(token, found.value);
  }

  private async caseOf(
    token: string,
    target: { firmId: string; clientId: string },
    year?: number,
  ): Promise<Found> {
    const list = await this.call('filing', token, get('/v1/cases'));
    if (!ok(list)) return { ok: false, response: list };
    const found = firmCaseOf(list.body, { ...target, year });
    return found
      ? { ok: true, value: found }
      : { ok: false, response: ownProblem(404, NOT_STARTED) };
  }

  private async progressOfCase(
    token: string,
    found: FirmCase,
  ): Promise<PortalOutcome<QuestionnaireProgress>> {
    const res = await this.call('filing', token, get(`/v1/cases/${seg(found.id)}/progress`));
    if (!ok(res) || !isRow(res.body)) return { ok: false, response: res };
    return { ok: true, value: progressOf(found, res.body) };
  }

  private async reviewOfCase(
    token: string,
    found: FirmCase,
  ): Promise<PortalOutcome<QuestionnaireReview>> {
    const [progress, answers, pack] = await Promise.all([
      this.progressOfCase(token, found),
      this.call('filing', token, get(`/v1/cases/${seg(found.id)}/answers`)),
      this.pack(token, found),
    ]);
    if (!progress.ok) return progress;
    if (!ok(answers)) return { ok: false, response: answers };
    const stored = isRow(answers.body) ? answers.body.answers : undefined;
    return { ok: true, value: reviewOf(found, progress.value, stored, pack) };
  }

  /** The year's questions (texts and option labels); undefined when the pack cannot be read (the review still opens). */
  private async pack(token: string, found: FirmCase): Promise<unknown> {
    if (!found.country) return undefined;
    try {
      const res = await this.call(
        'taxengine',
        token,
        get(`/v1/${seg(found.country)}/${String(found.taxYear)}/questions`),
      );
      return ok(res) ? res.body : undefined;
    } catch {
      return undefined;
    }
  }

  /** The default country of tax-engine's pack registry for her; undefined when it cannot say. */
  private async defaultCountry(token: string): Promise<string | undefined> {
    try {
      const res = await this.call('taxengine', token, get('/v1/jurisdictions'));
      const fallback = isRow(res.body) && isRow(res.body.default) ? res.body.default : {};
      return ok(res) && typeof fallback.country === 'string' ? fallback.country : undefined;
    } catch {
      return undefined;
    }
  }

  private call(service: FirmService, token: string, call: RecordCall): Promise<UpstreamResponse> {
    return this.upstream.call(service, token, call);
  }
}
