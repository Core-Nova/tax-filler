import type { ConsentDecision, ExportPart, PartResult } from '../models/account.js';
import type { AppReturn } from '../schemas/account.js';
import type { UpstreamResponse } from '../upstream.js';
import { callJson } from './http.js';

/** identity-service calls for the account screen: own sessions, password and e-mail changes, account deletion. */
export interface IdentityAccountClient {
  sessions(token: string): Promise<UpstreamResponse>;
  revokeSession(token: string, sessionId: string): Promise<UpstreamResponse>;
  signOutEverywhere(token: string): Promise<UpstreamResponse>;
  /** `POST /v1/users/me/sessions/sign-out-others` (G17): ends every other session, answers the ids that ended. */
  signOutOthers(token: string): Promise<UpstreamResponse>;
  /** `POST /v1/users/me/reauthentication/password` (G17): the password again, so this session counts as signed in recently. */
  reauthenticateWithPassword(token: string, password: string): Promise<UpstreamResponse>;
  /** `POST /v1/users/me/password` (G17a): the new password; answers the ids of the other sessions that ended. */
  changePassword(token: string, newPassword: string): Promise<UpstreamResponse>;
  /** `POST /v1/users/me/email-change` (G17a): a link to the new address. */
  requestEmailChange(token: string, email: string): Promise<UpstreamResponse>;
  /** `POST /v1/users/me/email-change/confirm` (G17a): the link's token; answers the ids of the other sessions that ended. */
  confirmEmailChange(token: string, linkToken: string): Promise<UpstreamResponse>;
  /** `GET /v1/users/me`: the account the token belongs to, its e-mail address among others. */
  me(token: string): Promise<UpstreamResponse>;
  /** `GET /v1/users/me/phone` (AF21): the number, whether it is verified, until when a code works. */
  phone(token: string): Promise<UpstreamResponse>;
  /** `PUT /v1/users/me/phone` (AF21): the number in E.164; identity texts a code. Needs a recent sign-in. */
  setPhone(token: string, number: string): Promise<UpstreamResponse>;
  /** `POST /v1/users/me/phone/code` (AF21): a new code for the unverified number. */
  resendPhoneCode(token: string): Promise<UpstreamResponse>;
  /** `POST /v1/users/me/phone/confirm` (AF21): the 6-digit code that was texted. */
  confirmPhone(token: string, code: string): Promise<UpstreamResponse>;
  /** `DELETE /v1/users/me/phone` (AF21). */
  removePhone(token: string): Promise<UpstreamResponse>;
  /** `DELETE /v1/users/me` with the password typed again, or without one after a re-authentication with Google. */
  deleteAccount(token: string, password: string | undefined): Promise<UpstreamResponse>;
  /** `POST /v1/users/me/reauthentication`: the one-use address of identity's confirmation page; [back]: the phone app's way back. */
  startReauthentication(token: string, back?: AppReturn): Promise<UpstreamResponse>;
  /** `GET /v1/users/me/sign-in-methods`. */
  signInMethods(token: string): Promise<UpstreamResponse>;
  /** `POST /v1/users/me/sign-in-methods/google`: the one-use address of identity's link page; [back]: the phone app's way back. */
  startGoogleLink(token: string, back?: AppReturn): Promise<UpstreamResponse>;
  /** `DELETE /v1/users/me/sign-in-methods/google`. */
  unlinkGoogle(token: string): Promise<UpstreamResponse>;
  /** `GET /v1/users/me/consents` (D15). */
  consents(token: string): Promise<UpstreamResponse>;
  /** `POST /v1/users/me/consents` (D15): one decision, with the channel the BFF derived. */
  decideConsent(token: string, decision: ConsentDecision): Promise<UpstreamResponse>;
}

export class HttpIdentityAccountClient implements IdentityAccountClient {
  constructor(
    private baseUrl: string,
    private timeoutMs = 5000,
  ) {}

  sessions(token: string) {
    return this.call(token, 'GET', '/v1/users/me/sessions');
  }
  revokeSession(token: string, sessionId: string) {
    return this.call(token, 'DELETE', `/v1/users/me/sessions/${encodeURIComponent(sessionId)}`);
  }
  signOutEverywhere(token: string) {
    return this.call(token, 'POST', '/v1/users/me/sessions/sign-out-everywhere');
  }
  signOutOthers(token: string) {
    return this.call(token, 'POST', '/v1/users/me/sessions/sign-out-others');
  }
  reauthenticateWithPassword(token: string, password: string) {
    return this.call(token, 'POST', '/v1/users/me/reauthentication/password', { password });
  }
  changePassword(token: string, newPassword: string) {
    return this.call(token, 'POST', '/v1/users/me/password', { newPassword });
  }
  requestEmailChange(token: string, email: string) {
    return this.call(token, 'POST', '/v1/users/me/email-change', { email });
  }
  confirmEmailChange(token: string, linkToken: string) {
    return this.call(token, 'POST', '/v1/users/me/email-change/confirm', { token: linkToken });
  }
  me(token: string) {
    return this.call(token, 'GET', '/v1/users/me');
  }
  phone(token: string) {
    return this.call(token, 'GET', '/v1/users/me/phone');
  }
  setPhone(token: string, number: string) {
    return this.call(token, 'PUT', '/v1/users/me/phone', { number });
  }
  resendPhoneCode(token: string) {
    return this.call(token, 'POST', '/v1/users/me/phone/code');
  }
  confirmPhone(token: string, code: string) {
    return this.call(token, 'POST', '/v1/users/me/phone/confirm', { code });
  }
  removePhone(token: string) {
    return this.call(token, 'DELETE', '/v1/users/me/phone');
  }
  deleteAccount(token: string, password: string | undefined) {
    return this.call(token, 'DELETE', '/v1/users/me', password === undefined ? {} : { password });
  }
  startReauthentication(token: string, back?: AppReturn) {
    return this.call(token, 'POST', '/v1/users/me/reauthentication', back);
  }
  signInMethods(token: string) {
    return this.call(token, 'GET', '/v1/users/me/sign-in-methods');
  }
  startGoogleLink(token: string, back?: AppReturn) {
    return this.call(token, 'POST', '/v1/users/me/sign-in-methods/google', back);
  }
  unlinkGoogle(token: string) {
    return this.call(token, 'DELETE', '/v1/users/me/sign-in-methods/google');
  }
  consents(token: string) {
    return this.call(token, 'GET', '/v1/users/me/consents');
  }
  decideConsent(token: string, decision: ConsentDecision) {
    return this.call(token, 'POST', '/v1/users/me/consents', decision);
  }

  private call(token: string, method: string, path: string, body?: unknown) {
    return callJson({
      baseUrl: this.baseUrl,
      token,
      method,
      path,
      body,
      timeoutMs: this.timeoutMs,
    });
  }
}

/** The owner-only `GET /v1/users/me/export` of each service, called with the user's own token. */
export interface ExportClient {
  /** Never rejects: a service that cannot be reached answers status 0. */
  fetchPart(part: ExportPart, token: string): Promise<PartResult>;
}

export type ExportUrls = Record<ExportPart, string>;

export class HttpExportClient implements ExportClient {
  constructor(
    private urls: ExportUrls,
    private timeoutMs = 15000,
  ) {}

  async fetchPart(part: ExportPart, token: string): Promise<PartResult> {
    try {
      const res = await callJson({
        baseUrl: this.urls[part],
        token,
        method: 'GET',
        path: '/v1/users/me/export',
        timeoutMs: this.timeoutMs,
      });
      return { part, status: res.status, body: res.body };
    } catch {
      return { part, status: 0, body: undefined };
    }
  }
}
