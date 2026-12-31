/**
 * The only way the app talks to the backend. On the web the session is a cookie the browser
 * attaches by itself; scripts never see a token. Changing requests carry the CSRF token that
 * `/me` returned.
 */
import type {
  AccountSessions as SessionList,
  Bootstrap,
  BrokerImport,
  ClientFlags,
  ConfirmManyResult,
  DataAccessPage,
  HomeView as HomeData,
  ConsentDecisionRequest,
  Consents,
  CreateDocument,
  Jurisdictions,
  LegalDocument,
  PackUi,
  LinkStart,
  AppReturn,
  Me as ApiMe,
  Problem,
  SignInMethods,
  Workspace,
  DocumentText,
} from '@taxfiller/api-types';
import type {
  DocumentFieldsResponse,
  DocumentValues,
  DocumentsResponse,
  DocItem,
  Proposal,
  UploadTicket,
} from '../documents/types';
import type {
  Acting,
  ClientEntry,
  Grant,
  Invitation,
  InvitationCreate,
  MyDelegations,
} from './delegationTypes';
import type {
  DetailsResponse,
  FieldError,
  MissingPage,
  PrepareResult,
  PutDetailsBody,
  Review,
} from './finishTypes';
import type { AnswerValue, CaseInfo, InterviewResponse } from '../interview/types';
import {
  SAVE_TIMEOUT_MS,
  backoffDelay,
  newIdempotencyKey,
  parseRetryAfter,
  shouldRetry,
} from './retryPolicy';

export type Me = ApiMe;

/** The answer of a portal invitation's acceptance (`POST /api/v1/portal-invitations/accept`). */
export interface PortalJoined {
  firmId: string;
  ready: boolean;
  active: boolean;
  tokenRefreshed: boolean;
}

/** The finished export: the text of the JSON file and the name to save it under. */
export interface ExportDownload {
  text: string;
  fileName: string;
  /** "Download my data": the file does not hold everything for every document (a very large account). */
  short?: boolean;
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    readonly requestId?: string,
    /** Per-field errors of a save (field and code only). */
    readonly errors: FieldError[] = [],
    /** Warning codes still to acknowledge (`warnings_not_acknowledged`). */
    readonly codes: string[] = [],
  ) {
    super(`${status} ${code}`);
  }

  /** The data export: the parts that could not be collected (service names); empty for every other error. */
  parts: string[] = [];

  /** The wait the server asked for (`Retry-After`) in milliseconds; read by the query client's retry (query/queryRetry.ts). */
  retryAfterMs?: number;

  /** The problem's own members (never `errors`); a screen reads the ones of its code, e.g. `nextAllowedAt` (429 `reminder_rate_limited`). */
  details: Record<string, unknown> = {};
}

export interface ApiOptions {
  baseUrl: string;
  fetchImpl?: typeof fetch;
  /** Sent as `X-Client-Version` and `X-Client-Platform` on every request (PV16); omitted when not set. */
  clientInfo?: { version: string; platform: 'ios' | 'android' | 'web' };
  /** Called once per answer of 426 `client_update_required`, before the error is thrown. */
  onUpdateRequired?: () => void;
  /** Called with false when a request failed for lack of connection, with true when any answer arrived. */
  onConnection?: (online: boolean) => void;
  /** Waits between repeats; tests pass a fake. */
  sleep?: (ms: number) => Promise<void>;
  /** Jitter source in [0, 1); tests pass a fixed one. */
  random?: () => number;
  /**
   * The phone app's tokens (G10, `features/auth`): every request carries `Authorization: Bearer` and no cookie or CSRF
   * token; a 401 renews the token once and repeats the call. Absent on the web, which uses the BFF cookie.
   */
  bearer?: BearerSource;
}

/** Where the phone app's access token comes from (`TokenSession`); null means signed out. */
interface BearerSource {
  accessToken(): Promise<string | null>;
  renew(): Promise<string | null>;
}

/** Per-call options of the request layer. */
export interface RequestExtra {
  ifMatch?: string;
  timeoutMs?: number;
  /** Sent as `Idempotency-Key`; with it a POST may be repeated. */
  idempotencyKey?: string;
  /** Repeats after the first try; 0 for a caller that queues instead (the answer save). */
  retries?: number;
  /** Sent as `Accept-Language` (`bg` or `en`): the language of the labels the firm API adds. */
  language?: string;
  /** Replaces `application/json` as the body type (a merge patch is `application/merge-patch+json`). */
  contentType?: string;
  /** The body is a `Blob` or text sent as it is, not as JSON (a CSV file, AF41); `contentType` says what it is. */
  raw?: boolean;
}

/** The request body: JSON, or the `Blob` or text as it is for a raw upload (a CSV file). */
function bodyOf(body: unknown, raw: boolean | undefined): BodyInit {
  return raw ? (body as Blob) : JSON.stringify(body);
}

export class Api {
  private csrfToken: string | undefined;
  private fetchImpl: typeof fetch;

  constructor(private options: ApiOptions) {
    this.fetchImpl = options.fetchImpl ?? ((...args) => fetch(...args));
  }

  /** The absolute address of a path on the BFF (for a stream the browser opens itself, such as server-sent events). */
  urlFor(path: string): string {
    return `${this.options.baseUrl}${path}`;
  }

  /** The BFF's sign-in start; [lang] (the app's language) becomes `ui_locales`, so the sign-in page opens in it. */
  loginUrl(lang?: string, confirmation?: string): string {
    const base = `${this.options.baseUrl}/api/v1/auth/login`;
    const query = new URLSearchParams({
      ...(lang ? { ui_locales: lang } : {}),
      ...(typeof confirmation === 'string' ? { confirmation } : {}),
    }).toString();
    return query ? `${base}?${query}` : base;
  }

  /** Returns the signed-in user, or null when nobody is signed in. */
  async me(): Promise<Me | null> {
    try {
      const me = await this.request<Me>('GET', '/api/v1/me');
      this.csrfToken = me.csrfToken;
      return me;
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) {
        this.csrfToken = undefined;
        return null;
      }
      throw e;
    }
  }

  /**
   * Who is signed in, the flags, the firm member and the portal contact in one call (GQ06); null when nobody is signed
   * in. Remembers the CSRF token like `me()`.
   */
  async bootstrap(): Promise<Bootstrap | null> {
    try {
      const answer = await this.request<Bootstrap>('GET', '/api/v1/bootstrap');
      if (answer.me.status === 'ok') this.csrfToken = answer.me.value?.csrfToken;
      return answer;
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) {
        this.csrfToken = undefined;
        return null;
      }
      throw e;
    }
  }

  /** A legal text in force (V08, public: works signed out); [lang] is `bg` or `en`. */
  legalDocument(document: string, lang: 'bg' | 'en', revision = 0): Promise<LegalDocument> {
    // a revision above 0 is a new address, so the browser does not answer from its five-minute cache (V46)
    const fresh = revision > 0 ? `&r=${String(revision)}` : '';
    const path = `/api/v1/legal/${encodeURIComponent(document)}?lang=${lang}${fresh}`;
    return this.request('GET', path);
  }

  /**
   * OP03: counts one opened screen by its route template (`POST /api/analytics/view`, body `{route}` only).
   * Fire-and-forget: one try, never repeated, every answer (also 429) and failure ignored, and a failure never marks
   * the app offline (a content blocker may refuse the call). Same headers and cookie as every call; the BFF passes
   * none of them on.
   */
  pageView(route: string): Promise<void> {
    return this.sendWith(undefined, 'POST', '/api/analytics/view', { route }).then(
      () => undefined,
      () => undefined,
    );
  }

  /** The `client: true` feature flags evaluated for the caller (anonymous allowed). */
  flags(): Promise<ClientFlags> {
    return this.request('GET', '/api/v1/flags');
  }

  /** [acceptTerms]: the person ticked the terms and privacy notice box (D15); the BFF adds the channel. */
  register(email: string, password: string, acceptTerms: boolean): Promise<void> {
    return this.request('POST', '/api/v1/auth/register', { email, password, acceptTerms });
  }

  verifyEmail(token: string): Promise<void> {
    return this.request('POST', '/api/v1/auth/verify-email', { token });
  }

  /** Always resolves for a well-formed address: the answer never says whether an account exists. */
  requestPasswordReset(email: string): Promise<void> {
    return this.request('POST', '/api/v1/auth/password-reset/requests', { email });
  }

  resetPassword(token: string, newPassword: string): Promise<void> {
    return this.request('POST', '/api/v1/auth/password-reset/confirm', { token, newPassword });
  }

  /** The signed-in devices of the account; the one asking is marked `current`. */
  accountSessions(): Promise<SessionList> {
    return this.request('GET', '/api/v1/account/sessions');
  }

  /** The ways in (password, Google). 404 while Google sign-in is off. */
  signInMethods(): Promise<SignInMethods> {
    return this.request('GET', '/api/v1/account/sign-in-methods');
  }

  /**
   * A one-use address on identity's pages; the browser window must navigate there. The phone app names its way back
   * ([back]: its redirect URI and a fresh state) and opens the address in the system browser.
   */
  startGoogleLink(back?: AppReturn): Promise<LinkStart> {
    return this.request('POST', '/api/v1/account/sign-in-methods/google', back);
  }

  /** The consents of the account (D15): each purpose with the version in force, the newest decision and the history. */
  consents(): Promise<Consents> {
    return this.request('GET', '/api/v1/account/consents');
  }

  /** Gives or withdraws one consent; answers the new state. 409 `outdated_version` or `withdrawal_not_allowed`. */
  decideConsent(body: ConsentDecisionRequest): Promise<Consents> {
    return this.request('POST', '/api/v1/account/consents', body);
  }

  /** 409 `last_sign_in_method` while Google is the only way in. */
  unlinkGoogle(): Promise<void> {
    return this.request('DELETE', '/api/v1/account/sign-in-methods/google');
  }

  /** "Who saw my data": accesses to the person's data by someone else, newest first; [cursor] for the next page. */
  dataAccess(cursor?: string): Promise<DataAccessPage> {
    const query = cursor ? `?cursor=${encodeURIComponent(cursor)}` : '';
    return this.request('GET', `/api/v1/account/data-access${query}`);
  }

  /** Ends one session (not the current one: that is a normal sign-out). */
  signOutSession(sessionId: string): Promise<void> {
    return this.request('DELETE', `/api/v1/account/sessions/${encodeURIComponent(sessionId)}`);
  }

  /** Ends every other session and keeps this one (G17); answers how many ended. */
  signOutOtherSessions(): Promise<{ ended: number }> {
    return this.request('POST', '/api/v1/account/sessions/sign-out-others');
  }

  /**
   * The password typed again (G17): this sign-in then counts as recent for a few minutes, which linking or unlinking
   * Google needs (else 403 `reauthentication_required`). 403 `wrong_password`, 429 `too_many_attempts`.
   */
  reauthenticate(password: string): Promise<{ recentUntil: string }> {
    return this.request('POST', '/api/v1/account/reauthentication', { password });
  }

  /** Ends every session, this one too; the cookie is gone afterwards. */
  signOutEverywhere(): Promise<void> {
    return this.request('POST', '/api/v1/account/sessions/sign-out-everywhere');
  }

  /**
   * Deletes the account for good. The password is typed again; a wrong one is 403 `wrong_password`. An account
   * without a password sends none, after confirming with Google (else 403 `reauthentication_required`).
   */
  deleteAccount(password?: string): Promise<void> {
    return this.request('POST', '/api/v1/account/deletion', password ? { password } : {});
  }

  /**
   * The identity page that confirms an account without a password with Google before deletion. The web navigates there;
   * the phone names its way back ([back]) and opens the page in the system browser.
   */
  startDeletionReauthentication(back?: AppReturn): Promise<LinkStart> {
    return this.request('POST', '/api/v1/account/deletion/reauthentication', back);
  }

  /**
   * Collects everything the services hold about the person into one JSON text. All or nothing: a
   * failure names the parts that did not answer (`ApiError.parts`) and nothing is returned.
   */
  async downloadMyData(): Promise<ExportDownload> {
    const res = await this.send('GET', '/api/v1/account/export', undefined, { retries: 0 });
    if (!res.ok) throw await this.problemOf(res);
    const disposition = res.headers.get('content-disposition') ?? '';
    const fileName = /filename="([^"]+)"/.exec(disposition)?.[1] ?? 'taxfiller-export.json';
    const short = res.headers.get('x-export-short') === 'true';
    return { text: await res.text(), fileName, short };
  }

  /**
   * A text file the BFF streams (the CSV of a report): the text as sent, the byte order mark kept (`Response.text()`
   * drops it, and Excel needs it to read Cyrillic), and the name from `Content-Disposition`.
   */
  async downloadFile(
    path: string,
    fallbackName: string,
    extra?: RequestExtra,
  ): Promise<ExportDownload> {
    const res = await this.send('GET', path, undefined, { retries: 0, ...extra });
    if (!res.ok) throw await this.problemOf(res);
    const bytes = new Uint8Array(await res.arrayBuffer());
    const marked = bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf;
    const text = new TextDecoder('utf-8').decode(bytes);
    const disposition = res.headers.get('content-disposition') ?? '';
    const fileName = /filename="([^"]+)"/.exec(disposition)?.[1] ?? fallbackName;
    return { text: marked && !text.startsWith('﻿') ? '﻿' + text : text, fileName };
  }

  /** A stored document the BFF streams (AF11): the bytes and the name the answer gives (a fallback without one). */
  async downloadBlob(
    path: string,
    fallbackName: string,
    extra?: RequestExtra,
  ): Promise<{ blob: Blob; fileName: string }> {
    const res = await this.send('GET', path, undefined, { retries: 0, ...extra });
    if (!res.ok) throw await this.problemOf(res);
    const disposition = res.headers.get('content-disposition') ?? '';
    const fileName = /filename="([^"]+)"/.exec(disposition)?.[1] ?? fallbackName;
    return { blob: await res.blob(), fileName };
  }

  async signOut(): Promise<void> {
    await this.request('POST', '/api/v1/auth/logout');
    this.csrfToken = undefined;
  }

  /** The countries and tax years the person may start a return in, and the registry's default (CY17). */
  jurisdictions(): Promise<Jurisdictions> {
    return this.request('GET', '/api/v1/jurisdictions');
  }

  /** The country wording of a jurisdiction's screens: the pack's `ui` messages by language, then key (CY18). */
  packUi(country: string, taxYear: number): Promise<PackUi> {
    return this.request(
      'GET',
      `/api/v1/jurisdictions/${encodeURIComponent(country)}/${taxYear}/ui`,
    );
  }

  /**
   * Creates the case for the country and tax year, or returns the one that exists. A missing country or year is the
   * pack registry's default. An accountant acting for a client may not start a case (that is the owner's, in person):
   * refused, this looks the client's case up instead and gives the refusal back when there is none.
   */
  async createCase(taxYear?: number, country?: string): Promise<CaseInfo> {
    const body = { ...(country ? { country } : {}), ...(taxYear ? { taxYear } : {}) };
    try {
      return await this.request<CaseInfo>('POST', '/api/v1/cases', body, {
        idempotencyKey: newIdempotencyKey(),
      });
    } catch (e) {
      if (!(e instanceof ApiError) || e.status !== 403) throw e;
      const existing = (await this.listCases().catch(() => [])).find(
        (c) =>
          (taxYear === undefined || c.taxYear === taxYear) &&
          (!country || (c.jurisdiction?.country ?? c.country ?? 'BG') === country),
      );
      if (existing) return existing;
      throw e;
    }
  }

  /** The five stages of the return, where each stands, and the one place to continue. */
  home(): Promise<HomeData> {
    return this.request('GET', '/api/v1/home');
  }

  listCases(): Promise<CaseInfo[]> {
    return this.request('GET', '/api/v1/cases');
  }

  /** The current step; with `at`, that earlier question instead (the server still decides what follows). */
  interview(caseId: string, at?: string, view?: 'block'): Promise<InterviewResponse> {
    const params = new URLSearchParams();
    if (at) params.set('at', at);
    if (view) params.set('view', view);
    const query = params.size > 0 ? `?${params.toString()}` : '';
    return this.request('GET', `/api/v1/cases/${encodeURIComponent(caseId)}/interview${query}`);
  }

  /** Stores an answer; `version` is the case version the client last saw (If-Match). */
  putAnswer(
    caseId: string,
    key: string,
    value: AnswerValue,
    version: number,
    view?: 'block',
  ): Promise<InterviewResponse> {
    const query = view ? `?view=${view}` : '';
    return this.request(
      'PUT',
      `/api/v1/cases/${encodeURIComponent(caseId)}/answers/${encodeURIComponent(key)}${query}`,
      { value },
      { ifMatch: `"${version}"`, timeoutMs: SAVE_TIMEOUT_MS, retries: 0 },
    );
  }

  getCase(caseId: string): Promise<CaseInfo> {
    return this.request('GET', `/api/v1/cases/${encodeURIComponent(caseId)}`);
  }

  /** What is needed and what was uploaded; `partial` when one of the two sources is down. */
  documents(caseId: string): Promise<DocumentsResponse> {
    return this.request('GET', `${this.docBase(caseId)}`);
  }

  createDocument(caseId: string, body: CreateDocument): Promise<UploadTicket> {
    return this.request('POST', this.docBase(caseId), body, {
      idempotencyKey: newIdempotencyKey(),
    });
  }

  completeDocument(
    caseId: string,
    documentId: string,
  ): Promise<{ documentId: string; status: string }> {
    return this.request(
      'POST',
      `${this.docBase(caseId)}/${encodeURIComponent(documentId)}/complete`,
    );
  }

  getDocument(caseId: string, documentId: string): Promise<DocItem> {
    return this.request('GET', `${this.docBase(caseId)}/${encodeURIComponent(documentId)}`);
  }

  /**
   * K19 (flag `documents.broker_csv`): a trade list in our own neutral CSV layout becomes one `broker_statement`
   * document per row. Sent once (no repeat: the same file again would only find the same documents).
   */
  importBrokerCsv(caseId: string, file: Blob): Promise<BrokerImport> {
    return this.request('POST', `${this.docBase(caseId)}/broker-csv`, file, {
      contentType: 'text/csv',
      raw: true,
      retries: 0,
      timeoutMs: 40_000,
    });
  }

  /** K19: confirms the proposals of these documents with the values they hold (at most 500 per call). */
  confirmManyProposals(
    caseId: string,
    documentIds: string[],
    version?: number,
  ): Promise<ConfirmManyResult> {
    return this.request(
      'POST',
      `${this.caseBase(caseId)}/proposals/confirm-many`,
      { documentIds },
      version === undefined ? {} : { ifMatch: `"${String(version)}"` },
    );
  }

  /** K19: the header-only template of the trade list (public, no data). */
  async brokerCsvTemplate(): Promise<string> {
    const res = await this.send('GET', '/api/v1/documents/broker-csv/template');
    if (!res.ok) throw await this.problemOf(res);
    return res.text();
  }

  /** Removes one document and what was stored for it; `version` is the case version the client last saw. */
  deleteDocument(caseId: string, documentId: string, version?: number): Promise<void> {
    return this.request(
      'DELETE',
      `${this.docBase(caseId)}/${encodeURIComponent(documentId)}`,
      undefined,
      version === undefined ? {} : { ifMatch: `"${version}"` },
    );
  }

  /** The fields (labels, types, choices) of a document type, so a document can be typed by hand. */
  documentFields(caseId: string, docType: string): Promise<DocumentFieldsResponse> {
    return this.request('GET', `${this.docBase(caseId)}/fields/${encodeURIComponent(docType)}`);
  }

  /** The values stored for one document, to edit them. */
  documentValues(caseId: string, documentId: string): Promise<DocumentValues> {
    return this.request('GET', `${this.docBase(caseId)}/${encodeURIComponent(documentId)}/values`);
  }

  /** Every line and value the scan read, also for a document of no known type (404 when none is kept). */
  documentText(caseId: string, documentId: string): Promise<DocumentText> {
    return this.request('GET', `${this.docBase(caseId)}/${encodeURIComponent(documentId)}/text`);
  }

  /** The values read from the document, awaiting the user's check. */
  proposal(caseId: string, documentId: string): Promise<Proposal> {
    return this.request(
      'GET',
      `/api/v1/cases/${encodeURIComponent(caseId)}/proposals/${encodeURIComponent(documentId)}`,
    );
  }

  /** Confirms the checked values; `version` is the case version the client last saw. */
  confirmProposal(
    caseId: string,
    documentId: string,
    fields: Record<string, string | number | boolean>,
    version: number,
  ): Promise<unknown> {
    return this.request(
      'POST',
      `/api/v1/cases/${encodeURIComponent(caseId)}/proposals/${encodeURIComponent(documentId)}/confirm`,
      { fields },
      { ifMatch: `"${version}"` },
    );
  }

  /** Values typed by hand for a document that is missing or could not be read. */
  submitManual(
    caseId: string,
    documentId: string,
    body: { docType: string; fields: Record<string, string | number | boolean> },
  ): Promise<unknown> {
    return this.request(
      'POST',
      `${this.docBase(caseId)}/${encodeURIComponent(documentId)}/manual`,
      body,
    );
  }

  /** The saved details; `reveal` asks for the whole personal number (owner only). */
  details(caseId: string, reveal = false): Promise<DetailsResponse> {
    return this.request('GET', `${this.caseBase(caseId)}/details${reveal ? '?reveal=egn' : ''}`);
  }

  putDetails(caseId: string, body: PutDetailsBody, version: number): Promise<DetailsResponse> {
    return this.request('PUT', `${this.caseBase(caseId)}/details`, body, {
      ifMatch: `"${version}"`,
    });
  }

  /** What is still needed, each with the place to open. */
  missing(caseId: string): Promise<MissingPage> {
    return this.request('GET', `${this.caseBase(caseId)}/missing`);
  }

  review(caseId: string): Promise<Review> {
    return this.request('GET', `${this.caseBase(caseId)}/review`);
  }

  /** Prepares the reviewed version; `acknowledged` are the codes of the warnings the person ticked. */
  prepare(caseId: string, version: number, acknowledged: string[]): Promise<PrepareResult> {
    return this.request(
      'POST',
      `${this.caseBase(caseId)}/prepare`,
      { acknowledged },
      { ifMatch: `"${version}"` },
    );
  }

  /** The client approves the return the accountant sent, at the version they reviewed (PV11, in person). */
  approve(caseId: string, version: number): Promise<CaseInfo> {
    return this.request('POST', `${this.caseBase(caseId)}/approve`, undefined, {
      ifMatch: `"${version}"`,
    });
  }

  /** The client sends the return back to the accountant with the reason (PV11, in person). */
  sendBack(caseId: string, version: number, note: string): Promise<CaseInfo> {
    return this.request(
      'POST',
      `${this.caseBase(caseId)}/send-back`,
      { note },
      { ifMatch: `"${version}"` },
    );
  }

  /** My grants as a client and as an accountant, and the invitations still open. */
  delegations(): Promise<MyDelegations> {
    return this.request('GET', '/api/v1/delegations');
  }

  /** Invites an accountant; the code goes to them by mail and is never in the answer. */
  inviteAccountant(body: InvitationCreate): Promise<Invitation> {
    return this.request('POST', '/api/v1/delegations/invitations', body);
  }

  cancelInvitation(id: string): Promise<void> {
    return this.request('DELETE', `/api/v1/delegations/invitations/${encodeURIComponent(id)}`);
  }

  /** Ends a grant the person gave (or, for an accountant, one they hold). */
  revokeGrant(id: string): Promise<void> {
    return this.request('DELETE', `/api/v1/delegations/${encodeURIComponent(id)}`);
  }

  /** The code from the invitation mail goes in the body, never in a URL. */
  acceptInvitation(code: string): Promise<Grant> {
    return this.request('POST', '/api/v1/delegations/invitations/accept', { code });
  }

  /**
   * Joins a firm with the code from the invitation mail (body only, never in an address). `tokenRefreshed` is true
   * when the session now carries the firm, so the workspace can open at once.
   */
  acceptFirmInvitation(code: string): Promise<{ tokenRefreshed: boolean }> {
    return this.request('POST', '/api/v1/firm-invitations/accept', { code });
  }

  /**
   * Joins a firm's client portal with the code from the invitation mail (body only). The call waits until the firm's
   * records have taken the acceptance over (about 8 s at most): `ready` false means accepted but not open yet,
   * `active` false that another workspace is still the active one, `tokenRefreshed` that the session now carries the firm.
   */
  acceptPortalInvitation(code: string): Promise<PortalJoined> {
    return this.request('POST', '/api/v1/portal-invitations/accept', { code });
  }

  /** The firms and client portals the person can open (the workspace switcher). */
  async workspaces(): Promise<Workspace[]> {
    const res = await this.request<{ items: Workspace[] }>('GET', '/api/v1/me/firms');
    return res.items;
  }

  /** Makes a firm or client portal the active one; the session is renewed when `tokenRefreshed`. */
  switchWorkspace(firmId: string): Promise<{ firmId: string; tokenRefreshed: boolean }> {
    return this.request('POST', '/api/v1/me/active-firm', { firmId });
  }

  /** A single-use code to continue this case's upload on the phone (flag `documents.qr_handoff`). */
  createHandoff(caseId: string): Promise<{ code: string; expiresAt: string; link: string }> {
    return this.request('POST', `/api/v1/cases/${encodeURIComponent(caseId)}/handoff`);
  }

  /** The phone trades the code for the case it continues; the code goes in the body. */
  redeemHandoff(code: string): Promise<{ caseId: string }> {
    return this.request('POST', '/api/v1/handoff/redeem', { code });
  }

  /** The clients an accountant may open (active grants held). */
  async clients(): Promise<ClientEntry[]> {
    const res = await this.request<{ clients: ClientEntry[] }>('GET', '/api/v1/clients');
    return res.clients;
  }

  /** Starts acting for a client; `me()` then carries `acting`. */
  openClient(grantId: string): Promise<Acting> {
    return this.request('POST', `/api/v1/clients/${encodeURIComponent(grantId)}/session`);
  }

  /** Stops acting for the client. */
  closeClient(grantId: string): Promise<void> {
    return this.request('DELETE', `/api/v1/clients/${encodeURIComponent(grantId)}/session`);
  }

  /** Address of the prepared PDF; the browser sends the session cookie. `inline` shows it instead of saving it. */
  preparedPdfUrl(caseId: string, preparationId: string, inline: boolean): string {
    const path = `${this.caseBase(caseId)}/preparations/${encodeURIComponent(preparationId)}/form.pdf`;
    return `${this.options.baseUrl}${path}${inline ? '?inline=1' : ''}`;
  }

  private caseBase(caseId: string): string {
    return `/api/v1/cases/${encodeURIComponent(caseId)}`;
  }

  /** Address of a page image. The browser sends the session cookie with the image request. */
  pageImageUrl(caseId: string, documentId: string, page: number): string {
    return `${this.options.baseUrl}${this.docBase(caseId)}/${encodeURIComponent(documentId)}/pages/${page}.png`;
  }

  private docBase(caseId: string): string {
    return `/api/v1/cases/${encodeURIComponent(caseId)}/documents`;
  }

  async request<T>(method: string, path: string, body?: unknown, extra?: RequestExtra): Promise<T> {
    const res = await this.send(method, path, body, extra);
    if (res.ok) {
      if (res.status === 204) return undefined as T;
      const text = await res.text();
      return (text ? JSON.parse(text) : undefined) as T;
    }
    throw await this.problemOf(res);
  }

  /**
   * The call with its repeats (see retryPolicy.ts). A network failure ends as `ApiError(0, 'network')`;
   * a transient answer (408, 429, 502-504) that is not repeated is returned for the caller to read.
   */
  private async send(
    method: string,
    path: string,
    body?: unknown,
    extra?: RequestExtra,
  ): Promise<Response> {
    const sleep = this.options.sleep ?? ((ms: number) => new Promise((r) => setTimeout(r, ms)));
    for (let attempt = 1; ; attempt += 1) {
      let failure: { status: number; retryAfterMs?: number; res?: Response };
      try {
        const res = await this.sendOnce(method, path, body, extra);
        this.options.onConnection?.(true);
        if (res.ok) return res;
        failure = {
          status: res.status,
          retryAfterMs: parseRetryAfter(res.headers.get('retry-after')),
          res,
        };
      } catch (e) {
        if (!(e instanceof ApiError)) throw e;
        failure = { status: 0 };
      }
      const again = shouldRetry({
        method,
        hasIdempotencyKey: Boolean(extra?.idempotencyKey),
        status: failure.status,
        attempt,
        maxRetries: extra?.retries,
        retryAfterMs: failure.retryAfterMs,
      });
      if (!again) {
        if (failure.res) return failure.res;
        this.options.onConnection?.(false);
        throw new ApiError(0, 'network');
      }
      await sleep(backoffDelay(attempt, this.options.random, failure.retryAfterMs));
    }
  }

  /**
   * One call; with a bearer source a 401 renews the token once and repeats it (the token may have ended between the
   * check and the BFF, or the session was renewed elsewhere).
   */
  private async sendOnce(
    method: string,
    path: string,
    body?: unknown,
    extra?: RequestExtra,
  ): Promise<Response> {
    const bearer = this.options.bearer;
    if (!bearer) return this.sendWith(undefined, method, path, body, extra);
    const res = await this.sendWith(
      await this.tokenOf(() => bearer.accessToken()),
      method,
      path,
      body,
      extra,
    );
    if (res.status !== 401) return res;
    const renewed = await this.tokenOf(() => bearer.renew());
    return renewed ? this.sendWith(renewed, method, path, body, extra) : res;
  }

  /** The bearer token, or none when signed out; failing to get one (offline) is `ApiError(0, 'network')`. */
  private async tokenOf(get: () => Promise<string | null>): Promise<string | null> {
    try {
      return await get();
    } catch {
      throw new ApiError(0, 'network');
    }
  }

  /**
   * One call with the session cookie and, for a changing method, the CSRF token, or with [token] as a bearer (no cookie,
   * no CSRF); a network failure is `ApiError(0, 'network')`.
   */
  private async sendWith(
    token: string | null | undefined,
    method: string,
    path: string,
    body?: unknown,
    extra?: RequestExtra,
  ): Promise<Response> {
    const headers: Record<string, string> = { accept: 'application/json' };
    if (token) headers['authorization'] = `Bearer ${token}`;
    if (extra?.ifMatch) headers['if-match'] = extra.ifMatch;
    if (extra?.idempotencyKey) headers['idempotency-key'] = extra.idempotencyKey;
    if (body !== undefined) headers['content-type'] = extra?.contentType ?? 'application/json';
    if (extra?.language) headers['accept-language'] = extra.language;
    if (method !== 'GET' && this.csrfToken && !this.options.bearer)
      headers['x-csrf-token'] = this.csrfToken;
    const info = this.options.clientInfo;
    if (info) {
      headers['x-client-version'] = info.version;
      headers['x-client-platform'] = info.platform;
    }

    const abort = extra?.timeoutMs ? new AbortController() : undefined;
    const timer = abort ? setTimeout(() => abort.abort(), extra?.timeoutMs) : undefined;
    try {
      const res = await this.fetchImpl(`${this.options.baseUrl}${path}`, {
        method,
        headers,
        // the phone app sends its token, never a cookie
        credentials: this.options.bearer ? 'omit' : 'include',
        ...(body !== undefined ? { body: bodyOf(body, extra?.raw) } : {}),
        ...(abort ? { signal: abort.signal } : {}),
      });
      if (res.status === 426) this.options.onUpdateRequired?.();
      return res;
    } catch {
      throw new ApiError(0, 'network');
    } finally {
      clearTimeout(timer);
    }
  }

  /** The `ApiError` for an unsuccessful answer: the problem's code, request id, field errors, codes and parts. */
  private async problemOf(res: Response): Promise<ApiError> {
    let code = 'generic';
    let requestId: string | undefined;
    let errors: FieldError[] = [];
    let codes: string[] = [];
    let parts: string[] = [];
    let details: Record<string, unknown> = {};
    try {
      // `errors` is narrowed: the BFF sends field and code together for a save
      const problem = (await res.json()) as Partial<
        Pick<Problem, 'code' | 'requestId' | 'codes' | 'parts'>
      > & { errors?: FieldError[] };
      code = problem.code ?? code;
      requestId = problem.requestId;
      errors = Array.isArray(problem.errors) ? problem.errors : [];
      codes = Array.isArray(problem.codes) ? problem.codes : [];
      parts = Array.isArray(problem.parts) ? problem.parts : [];
      details = problem;
    } catch {
      // not a problem body; keep the generic code
    }
    const error = new ApiError(res.status, code, requestId, errors, codes);
    error.parts = parts;
    error.details = details;
    error.retryAfterMs = parseRetryAfter(res.headers.get('retry-after'));
    return error;
  }
}
