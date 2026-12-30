import type { IdentityAccountClient } from '../clients/account.js';
import type { ConsentDecision } from '../models/account.js';
import type { Outcome } from '../models/finish.js';
import type { AppReturn } from '../schemas/account.js';
import type { UpstreamResponse } from '../upstream.js';
import { asObject, attempt, passThrough } from './upstreamOutcome.js';

/** The identity page that starts a Google link (identity's `GooglePageController`). */
const LINK_PATH = '/login/google/link';
/** The identity page that confirms the person with Google before a deletion (identity's `GoogleReauthController`). */
const CONFIRM_PATH = '/login/google/confirm';

const run = async (call: () => Promise<UpstreamResponse>): Promise<Outcome<unknown>> =>
  passThrough(await attempt(call));

/**
 * The identity session ids an account change ended (G17, G17a), so their BFF sessions end too. Anything but a list of
 * strings from identity is a bad upstream answer (502): nothing is guessed.
 */
async function endedSessions(
  call: () => Promise<UpstreamResponse>,
): Promise<Outcome<{ ended: string[] }>> {
  const outcome = await run(call);
  if (!outcome.ok) return outcome;
  const ended = asObject(outcome.value).ended;
  if (!Array.isArray(ended) || !ended.every((id) => typeof id === 'string')) {
    return { ok: false, status: 502, code: 'upstream_error' };
  }
  return { ok: true, status: 200, value: { ended } };
}

const textOrNull = (v: unknown) => (typeof v === 'string' ? v : null);

/** The phone status as the screen needs it: the four known fields, anything else from identity is dropped. */
function phoneStatusOf(outcome: Outcome<unknown>): Outcome<unknown> {
  if (!outcome.ok) return outcome;
  const { number, verified, verifiedAt, codeExpiresAt } = asObject(outcome.value);
  if (typeof verified !== 'boolean') return { ok: false, status: 502, code: 'upstream_error' };
  return {
    ok: true,
    status: outcome.status,
    value: {
      number: textOrNull(number),
      verified,
      verifiedAt: textOrNull(verifiedAt),
      codeExpiresAt: textOrNull(codeExpiresAt),
    },
  };
}

/** A texted code (AF21): 202 with when it ends and when another may be asked for, else a bad upstream answer. */
async function codeSent(call: () => Promise<UpstreamResponse>): Promise<Outcome<unknown>> {
  const outcome = await run(call);
  if (!outcome.ok) return outcome;
  const { status, expiresAt, resendAfter } = asObject(outcome.value);
  if (status !== 'code_sent' || typeof expiresAt !== 'string' || typeof resendAfter !== 'string') {
    return { ok: false, status: 502, code: 'upstream_error' };
  }
  return { ok: true, status: 202, value: { status, expiresAt, resendAfter } };
}

/**
 * Sessions and account deletion, passed on to identity-service with the caller's own token. Identity
 * decides: owner only, fresh password for the deletion (or a fresh Google sign-in for an account without one). The password goes through and is never kept
 * or logged (this class has no logger).
 */
export class AccountService {
  /**
   * @param linkOrigin the identity issuer (public address): a link ticket address is returned only when it
   *   points there, so a compromised or misconfigured upstream cannot turn the route into an open redirect.
   */
  constructor(
    private identity: IdentityAccountClient,
    private linkOrigin?: string,
  ) {}

  sessions(token: string) {
    return run(() => this.identity.sessions(token));
  }
  revokeSession(token: string, sessionId: string) {
    return run(() => this.identity.revokeSession(token, sessionId));
  }
  /**
   * "Sign out": ends identity's session of this sign-in (its `sid`), which also ends identity's browser session of it, so
   * the next "Sign in" on this computer asks for the password again. Tried a second time when identity did not answer
   * or failed (5xx); an answer such as 404 (already ended) is final.
   */
  async endSignIn(token: string, sessionId: string) {
    const first = await this.revokeSession(token, sessionId);
    return first.ok || first.status < 500 ? first : this.revokeSession(token, sessionId);
  }
  signOutEverywhere(token: string) {
    return run(() => this.identity.signOutEverywhere(token));
  }
  /** "Sign out all other devices" (G17): the identity session ids that ended. */
  signOutOthers(token: string): Promise<Outcome<{ ended: string[] }>> {
    return endedSessions(() => this.identity.signOutOthers(token));
  }
  /** "Change password" (G17a): the new password is passed on, never kept or logged; answers the other sessions that ended. */
  changePassword(token: string, newPassword: string): Promise<Outcome<{ ended: string[] }>> {
    return endedSessions(() => this.identity.changePassword(token, newPassword));
  }
  /** "Change e-mail" (G17a): identity sends the link to the new address; the address is never kept or logged here. */
  async requestEmailChange(token: string, email: string): Promise<Outcome<unknown>> {
    const outcome = await run(() => this.identity.requestEmailChange(token, email));
    if (!outcome.ok) return outcome;
    const { status, expiresAt } = asObject(outcome.value);
    if (status !== 'verification_sent' || typeof expiresAt !== 'string') {
      return { ok: false, status: 502, code: 'upstream_error' };
    }
    return { ok: true, status: 202, value: { status, expiresAt } };
  }
  /** The link's token from the new address (G17a); answers the other sessions that ended. */
  confirmEmailChange(token: string, linkToken: string): Promise<Outcome<{ ended: string[] }>> {
    return endedSessions(() => this.identity.confirmEmailChange(token, linkToken));
  }
  /**
   * The account's e-mail address, for its owner's own screens (the withdrawal statement says where the receipt goes).
   * Nothing else of identity's answer is passed on; the address is never kept or logged here.
   */
  async email(token: string): Promise<Outcome<{ email: string }>> {
    const outcome = await run(() => this.identity.me(token));
    if (!outcome.ok) return outcome;
    const { email } = asObject(outcome.value);
    if (typeof email !== 'string' || email === '') {
      return { ok: false, status: 502, code: 'upstream_error' };
    }
    return { ok: true, status: 200, value: { email } };
  }
  /** The phone number and whether it is verified (AF21); only the four known fields are passed on. */
  async phone(token: string): Promise<Outcome<unknown>> {
    return phoneStatusOf(await run(() => this.identity.phone(token)));
  }
  /** Sets the number and texts a code (AF21); the number is passed on and never kept or logged here. */
  setPhone(token: string, number: string): Promise<Outcome<unknown>> {
    return codeSent(() => this.identity.setPhone(token, number));
  }
  /** A new code for the unverified number (AF21). */
  resendPhoneCode(token: string): Promise<Outcome<unknown>> {
    return codeSent(() => this.identity.resendPhoneCode(token));
  }
  /** The texted code (AF21); passed on and never kept or logged. */
  async confirmPhone(token: string, code: string): Promise<Outcome<unknown>> {
    return phoneStatusOf(await run(() => this.identity.confirmPhone(token, code)));
  }
  removePhone(token: string) {
    return run(() => this.identity.removePhone(token));
  }
  /** The password typed again (G17); passed on and never kept or logged. */
  reauthenticateWithPassword(token: string, password: string) {
    return run(() => this.identity.reauthenticateWithPassword(token, password));
  }
  deleteAccount(token: string, password: string | undefined) {
    return run(() => this.identity.deleteAccount(token, password));
  }

  signInMethods(token: string) {
    return run(() => this.identity.signInMethods(token));
  }
  unlinkGoogle(token: string) {
    return run(() => this.identity.unlinkGoogle(token));
  }

  consents(token: string) {
    return run(() => this.identity.consents(token));
  }
  decideConsent(token: string, decision: ConsentDecision) {
    return run(() => this.identity.decideConsent(token, decision));
  }

  /**
   * Starts linking Google; the address identity answers is checked before it reaches the browser. [back]: the phone app's
   * way back, passed on for identity to check.
   */
  startGoogleLink(token: string, back?: AppReturn): Promise<Outcome<unknown>> {
    return this.ticketAddress(() => this.identity.startGoogleLink(token, back), LINK_PATH);
  }

  /** Starts the Google confirmation before deleting an account without a password; the address is checked the same way. */
  startReauthentication(token: string, back?: AppReturn): Promise<Outcome<unknown>> {
    return this.ticketAddress(() => this.identity.startReauthentication(token, back), CONFIRM_PATH);
  }

  private async ticketAddress(
    call: () => Promise<UpstreamResponse>,
    path: string,
  ): Promise<Outcome<unknown>> {
    const outcome = await run(call);
    if (!outcome.ok) return outcome;
    const value = asObject(outcome.value);
    const url = typeof value.url === 'string' ? value.url : '';
    if (!this.isIdentityPage(url, path) || typeof value.expiresAt !== 'string') {
      return { ok: false, status: 502, code: 'upstream_error' };
    }
    return { ok: true, status: outcome.status, value: { url, expiresAt: value.expiresAt } };
  }

  private isIdentityPage(url: string, path: string): boolean {
    if (!this.linkOrigin) return false;
    try {
      const parsed = new URL(url);
      return (
        parsed.origin === new URL(this.linkOrigin).origin &&
        parsed.pathname === path &&
        !parsed.username &&
        !parsed.password
      );
    } catch {
      return false;
    }
  }
}
