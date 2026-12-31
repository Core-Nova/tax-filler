import { FIRM_ROLES, type FirmRoleName } from '@taxfiller/authz';
import type { RecordUpstream } from '../clients/records.js';
import type { Firm, FirmClaims, Me } from '../models/firm.js';
import type { UpstreamResponse } from '../upstream.js';
import type { ScreenOutcome } from './firmScreens.js';

const FIRM_PATH = '/v1/firms/current';
const ACCEPTANCES_PATH = '/v1/firms/current/acceptances';
const MERGE_PATCH = 'application/merge-patch+json';

/** The permissions the member's firm roles hold outright (catalogue order, no duplicates); conditional ones are left out. */
export function permissionsOf(roles: string[]): string[] {
  const held = new Set<string>();
  for (const role of roles) {
    const bundle = Object.hasOwn(FIRM_ROLES, role) ? FIRM_ROLES[role as FirmRoleName] : undefined;
    bundle?.permissions.forEach((permission) => held.add(permission));
  }
  return [...held].sort();
}

/** Only the contract's fields of identity's firm. */
function firmOf(body: unknown): Firm | undefined {
  if (typeof body !== 'object' || body === null) return undefined;
  const raw = body as Record<string, unknown>;
  if (typeof raw.id !== 'string' || typeof raw.name !== 'string') return undefined;
  const firm: Firm = { id: raw.id, name: raw.name };
  if (raw.defaultLanguage === 'bg' || raw.defaultLanguage === 'en') {
    firm.defaultLanguage = raw.defaultLanguage;
  }
  if (typeof raw.timezone === 'string') firm.timezone = raw.timezone;
  if (typeof raw.mailDomain === 'string') firm.mailDomain = raw.mailDomain;
  return firm;
}

/**
 * The signed-in member and the firm settings (`/api/firm/v1/me`, `/firm`), from the token's `ws` claims and
 * identity-service's active firm (`/v1/firms/current`), always with the member's own token.
 */
export class FirmAccountService {
  constructor(
    private readonly upstream: RecordUpstream,
    private readonly timeoutMs: number,
  ) {}

  /**
   * The member from the token, with the firm from identity. identity refusing (403 `member_inactive`, 404) is the
   * answer; identity not answering only leaves `firm` out (`partial: [firm]`), so the CSRF token still arrives.
   */
  async me(token: string, claims: FirmClaims, csrfToken?: string): Promise<ScreenOutcome<Me>> {
    // a bearer caller (phone app) has no CSRF token: the contract marks it cookie sessions only
    const me = {
      memberId: claims.memberId,
      firmId: claims.firmId,
      roles: [...claims.roles],
      permissions: permissionsOf(claims.roles),
      ...(csrfToken === undefined ? {} : { csrfToken }),
    } as Me;
    const res = await this.read(token);
    if (res && res.status >= 400 && res.status < 500 && res.status !== 401) {
      return { ok: false, response: res };
    }
    const firm = res && res.status === 200 ? firmOf(res.body) : undefined;
    return { ok: true, value: firm ? { ...me, firm } : { ...me, partial: ['firm'] } };
  }

  /** identity's answer as it is (the route passes problems on unchanged and the `ETag`). */
  async firm(token: string): Promise<UpstreamResponse> {
    return this.upstream.call('identity', token, { method: 'GET', path: FIRM_PATH, headers: {} });
  }

  async changeFirm(token: string, patch: unknown, ifMatch: string): Promise<UpstreamResponse> {
    return this.upstream.call('identity', token, {
      method: 'PATCH',
      path: FIRM_PATH,
      body: patch,
      headers: { 'if-match': ifMatch, 'content-type': MERGE_PATCH },
    });
  }

  /** V46: what the firm accepted of its contract (accountant terms, data processing addendum) and what is missing. */
  async acceptances(token: string): Promise<UpstreamResponse> {
    return this.upstream.call('identity', token, {
      method: 'GET',
      path: ACCEPTANCES_PATH,
      headers: {},
    });
  }

  async accept(token: string, body: unknown): Promise<UpstreamResponse> {
    return this.upstream.call('identity', token, {
      method: 'POST',
      path: ACCEPTANCES_PATH,
      body,
      headers: { 'content-type': 'application/json' },
    });
  }

  private async read(token: string): Promise<UpstreamResponse | undefined> {
    try {
      return await this.upstream.call('identity', token, {
        method: 'GET',
        path: FIRM_PATH,
        headers: {},
        timeoutMs: this.timeoutMs,
      });
    } catch {
      return undefined;
    }
  }
}
