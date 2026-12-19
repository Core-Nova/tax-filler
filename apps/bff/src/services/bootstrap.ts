import type { ClientFlagService, ClientFlags } from './flags.js';
import type { ActingService } from './delegation.js';
import { firmClaimsOf, portalClaimsOf } from './firmClaims.js';
import type { FirmAccountService } from './firmAccount.js';
import type { PortalService } from './portal.js';
import { tierOf } from './tierClaims.js';
import { isTimeout } from '../upstreamErrors.js';
import type { Session } from '../session.js';

/** One part of the bootstrap answer: its value, "not applicable" (`none`), or why it could not be read. */
export type Part<T> =
  | { status: 'ok'; value: T }
  | { status: 'none' }
  | { status: 'unavailable'; code: 'upstream_timeout' | 'upstream_error' | 'not_available' };

/** The signed-in caller, as `GET /api/v1/me` answers. */
export interface MeView {
  id: string;
  roles: string[];
  tier: string;
  via: 'cookie' | 'bearer';
  csrfToken?: string | undefined;
  sessionExpiresAt?: string | undefined;
  acting: unknown;
}

export interface BootstrapAnswer {
  me: Part<MeView>;
  flags: Part<ClientFlags>;
  firm: Part<unknown>;
  portal: Part<{ contactId: string }>;
}

/** Who asks: the request's authentication (cookie session or bearer token). */
export interface BootstrapCaller {
  userId: string;
  roles: string[];
  via: 'cookie' | 'bearer';
  token: string;
  session?: Session | undefined;
}

/** The services behind each part; a part whose service is not wired answers `not_available` (`none` for firm and portal). */
export interface BootstrapSources {
  maxSessionMs: number;
  acting?: Pick<ActingService, 'current'> | undefined;
  flags?: Pick<ClientFlagService, 'forSubject'> | undefined;
  firm?: Pick<FirmAccountService, 'me'> | undefined;
  portal?: Pick<PortalService, 'accessesOf'> | undefined;
}

const unavailable = (e: unknown): Part<never> => ({
  status: 'unavailable',
  code: isTimeout(e) ? 'upstream_timeout' : 'upstream_error',
});

/** `GET /api/v1/me`'s answer for this caller; shared with the route of that name. */
export async function describeMe(
  caller: BootstrapCaller,
  maxSessionMs: number,
  acting: Pick<ActingService, 'current'> | undefined,
): Promise<MeView> {
  const { session } = caller;
  return {
    id: caller.userId,
    roles: caller.roles,
    // the account tier from the token (AC02); GET /api/v1/me/tier reads it fresh from identity
    tier: tierOf(caller.token),
    via: caller.via,
    // the browser sends this back in the x-csrf-token header on changing requests
    csrfToken: session?.csrfToken,
    sessionExpiresAt: session
      ? new Date(session.createdAt + maxSessionMs).toISOString()
      : undefined,
    // the client an accountant currently acts for, if any (no token)
    acting: session && acting ? ((await acting.current(session.id)) ?? null) : null,
  };
}

/**
 * What the client's entry gates need in one answer (GQ06): who is signed in, the client flags, the firm member and
 * the portal contact. Each part is read on its own with the caller's own token; one failing part is `unavailable`
 * and the others still answer. Nothing here is read that the separate endpoints do not answer as well.
 */
export class BootstrapService {
  constructor(private readonly sources: BootstrapSources) {}

  async bootstrap(caller: BootstrapCaller): Promise<BootstrapAnswer> {
    const [me, flags, firm, portal] = await Promise.all([
      this.me(caller),
      this.flags(caller),
      this.firm(caller),
      this.portal(caller),
    ]);
    return { me, flags, firm, portal };
  }

  private async me(caller: BootstrapCaller): Promise<Part<MeView>> {
    try {
      const { maxSessionMs, acting } = this.sources;
      return { status: 'ok', value: await describeMe(caller, maxSessionMs, acting) };
    } catch (e) {
      return unavailable(e);
    }
  }

  private async flags(caller: BootstrapCaller): Promise<Part<ClientFlags>> {
    const { flags } = this.sources;
    if (!flags) return { status: 'unavailable', code: 'not_available' };
    try {
      const subject = { userId: caller.userId, roles: caller.roles };
      return { status: 'ok', value: await flags.forSubject(subject) };
    } catch (e) {
      return unavailable(e);
    }
  }

  /** `GET /api/firm/v1/me`: a refusal of identity (403, 404) is "not a member", as the client reads it. */
  private async firm(caller: BootstrapCaller): Promise<Part<unknown>> {
    const { firm } = this.sources;
    const claims = firm ? firmClaimsOf(caller.token) : undefined;
    if (!firm || !claims) return { status: 'none' };
    try {
      const csrf = caller.via === 'cookie' ? caller.session?.csrfToken : undefined;
      const outcome = await firm.me(caller.token, claims, csrf);
      if (outcome.ok) return { status: 'ok', value: outcome.value };
      return outcome.response.status < 500 ? { status: 'none' } : unavailable(undefined);
    } catch (e) {
      return unavailable(e);
    }
  }

  /** The portal gate of `/api/portal/`: a contact token with at least one active access. */
  private async portal(caller: BootstrapCaller): Promise<Part<{ contactId: string }>> {
    const { portal } = this.sources;
    const claims = portal ? portalClaimsOf(caller.token) : undefined;
    if (!portal || !claims) return { status: 'none' };
    try {
      const first = (await portal.accessesOf(claims))[0];
      return first ? { status: 'ok', value: { contactId: first.contactId } } : { status: 'none' };
    } catch (e) {
      return unavailable(e);
    }
  }
}
