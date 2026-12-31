import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Outcome } from '../models/finish.js';
import { consentChannel } from '../models/account.js';
import {
  AppReturnBody,
  ChangePasswordBody,
  ConsentBody,
  DataAccessQuery,
  DeleteAccountBody,
  EmailChangeBody,
  EmailChangeConfirmBody,
  PhoneBody,
  PhoneCodeBody,
  ReauthenticateBody,
  SessionParams,
} from '../schemas/account.js';
import type { AccountService } from '../services/account.js';
import type { AccountExportService } from '../services/accountExport.js';
import type { DataAccessService } from '../services/dataAccess.js';
import { invalid, problem, problemWith } from './problem.js';

export interface AccountDeps {
  account: AccountService;
  export: AccountExportService;
  /** "Who saw my data" (audit-service); when absent the route does not exist. */
  dataAccess?: DataAccessService;
  /** Ends every BFF session of the caller, this one included (after sign-out everywhere or deletion). */
  endAllSessions: (req: FastifyRequest, reply: FastifyReply) => Promise<void>;
  /** Ends the BFF sessions of [userId] that belong to identity session [sid] (after "sign out" of one device). */
  endSessionsOf: (userId: string, sid: string) => Promise<void>;
}

/** Sends a service outcome: the value as JSON, or the failure as a problem. Nothing is logged. */
function send<T>(req: FastifyRequest, reply: FastifyReply, outcome: Outcome<T>) {
  reply.header('cache-control', 'no-store');
  if (!outcome.ok) return problemWith(req, reply, outcome);
  return reply.code(outcome.status).send(outcome.value);
}

function registerSessionRoutes(
  app: FastifyInstance,
  { account, endAllSessions, endSessionsOf }: AccountDeps,
): void {
  app.get('/api/v1/account/sessions', async (req, reply) => {
    if (!req.auth) return problem(req, reply, 401, 'unauthenticated', 'Sign in required');
    return send(req, reply, await account.sessions(req.auth.token));
  });

  app.delete('/api/v1/account/sessions/:id', async (req, reply) => {
    if (!req.auth) return problem(req, reply, 401, 'unauthenticated', 'Sign in required');
    const params = SessionParams.safeParse(req.params);
    if (!params.success) return problem(req, reply, 404, 'session_not_found', 'Not found');
    const outcome = await account.revokeSession(req.auth.token, params.data.id);
    // the BFF session of that device ends now, not when its access token runs out
    if (outcome.ok) await endSessionsOf(req.auth.userId, params.data.id);
    return send(req, reply, outcome);
  });

  // G17: identity ends every other session and names them; their BFF sessions end now too, this one stays
  app.post('/api/v1/account/sessions/sign-out-others', async (req, reply) => {
    if (!req.auth) return problem(req, reply, 401, 'unauthenticated', 'Sign in required');
    return sendEnded(req, reply, await account.signOutOthers(req.auth.token), endSessionsOf);
  });

  // G17: the password again, so this session counts as signed in recently for changes of sign-in methods
  app.post('/api/v1/account/reauthentication', async (req, reply) => {
    if (!req.auth) return problem(req, reply, 401, 'unauthenticated', 'Sign in required');
    const body = ReauthenticateBody.safeParse(req.body);
    if (!body.success) return invalid(req, reply);
    return send(
      req,
      reply,
      await account.reauthenticateWithPassword(req.auth.token, body.data.password),
    );
  });

  // identity ends every session, this one too: every BFF session of the person goes with it
  app.post('/api/v1/account/sessions/sign-out-everywhere', async (req, reply) => {
    if (!req.auth) return problem(req, reply, 401, 'unauthenticated', 'Sign in required');
    const outcome = await account.signOutEverywhere(req.auth.token);
    if (outcome.ok) await endAllSessions(req, reply);
    return send(req, reply, outcome);
  });
}

/**
 * After a change that ended identity's other sessions (G17a): their BFF sessions end now too, this one stays; the answer
 * says how many devices were signed out.
 */
async function sendEnded(
  req: FastifyRequest,
  reply: FastifyReply,
  outcome: Outcome<{ ended: string[] }>,
  endSessionsOf: AccountDeps['endSessionsOf'],
) {
  if (!outcome.ok || !req.auth) return send(req, reply, outcome);
  const { userId } = req.auth;
  await Promise.all(outcome.value.ended.map((sid) => endSessionsOf(userId, sid)));
  return send(req, reply, { ok: true, status: 200, value: { ended: outcome.value.ended.length } });
}

/**
 * The account's e-mail address, "Change password" and "Change e-mail" (G17a). Identity asks for a recent sign-in (403 `reauthentication_required`, the app
 * then asks for the password and tries again). Passwords, addresses and link tokens are passed on and never logged.
 */
function registerChangeRoutes(app: FastifyInstance, { account, endSessionsOf }: AccountDeps): void {
  app.get('/api/v1/account/email', async (req, reply) => {
    if (!req.auth) return problem(req, reply, 401, 'unauthenticated', 'Sign in required');
    return send(req, reply, await account.email(req.auth.token));
  });

  app.post('/api/v1/account/password', async (req, reply) => {
    if (!req.auth) return problem(req, reply, 401, 'unauthenticated', 'Sign in required');
    const body = ChangePasswordBody.safeParse(req.body);
    if (!body.success) return invalid(req, reply);
    const outcome = await account.changePassword(req.auth.token, body.data.newPassword);
    return sendEnded(req, reply, outcome, endSessionsOf);
  });

  app.post('/api/v1/account/email-change', async (req, reply) => {
    if (!req.auth) return problem(req, reply, 401, 'unauthenticated', 'Sign in required');
    const body = EmailChangeBody.safeParse(req.body);
    if (!body.success) return invalid(req, reply);
    return send(req, reply, await account.requestEmailChange(req.auth.token, body.data.email));
  });

  app.post('/api/v1/account/email-change/confirm', async (req, reply) => {
    if (!req.auth) return problem(req, reply, 401, 'unauthenticated', 'Sign in required');
    const body = EmailChangeConfirmBody.safeParse(req.body);
    if (!body.success) return invalid(req, reply);
    const outcome = await account.confirmEmailChange(req.auth.token, body.data.token);
    return sendEnded(req, reply, outcome, endSessionsOf);
  });
}

/**
 * The account's phone number (AF21): identity keeps it and checks the code; its answers (404 while the flag
 * `identity.phone_number` is off, 403 `reauthentication_required`, 429 `too_many_requests` and `too_many_attempts`) are
 * relayed. The number and the code are passed on and never logged; the number is checked to be E.164 before the call.
 */
function registerPhoneRoutes(app: FastifyInstance, { account }: AccountDeps): void {
  app.get('/api/v1/account/phone', async (req, reply) => {
    if (!req.auth) return problem(req, reply, 401, 'unauthenticated', 'Sign in required');
    return send(req, reply, await account.phone(req.auth.token));
  });

  app.put('/api/v1/account/phone', async (req, reply) => {
    if (!req.auth) return problem(req, reply, 401, 'unauthenticated', 'Sign in required');
    const body = PhoneBody.safeParse(req.body);
    if (!body.success) return invalid(req, reply);
    return send(req, reply, await account.setPhone(req.auth.token, body.data.number));
  });

  app.delete('/api/v1/account/phone', async (req, reply) => {
    if (!req.auth) return problem(req, reply, 401, 'unauthenticated', 'Sign in required');
    return send(req, reply, await account.removePhone(req.auth.token));
  });

  app.post('/api/v1/account/phone/code', async (req, reply) => {
    if (!req.auth) return problem(req, reply, 401, 'unauthenticated', 'Sign in required');
    return send(req, reply, await account.resendPhoneCode(req.auth.token));
  });

  app.post('/api/v1/account/phone/confirm', async (req, reply) => {
    if (!req.auth) return problem(req, reply, 401, 'unauthenticated', 'Sign in required');
    const body = PhoneCodeBody.safeParse(req.body);
    if (!body.success) return invalid(req, reply);
    return send(req, reply, await account.confirmPhone(req.auth.token, body.data.code));
  });
}

/** No body (the web app) is no way back; a body must be a whole `AppReturn`. */
function optionalAppReturn(raw: unknown) {
  return raw === undefined || raw === null
    ? { success: true as const, data: undefined }
    : AppReturnBody.safeParse(raw);
}

function registerSignInMethodRoutes(app: FastifyInstance, { account }: AccountDeps): void {
  app.get('/api/v1/account/sign-in-methods', async (req, reply) => {
    if (!req.auth) return problem(req, reply, 401, 'unauthenticated', 'Sign in required');
    return send(req, reply, await account.signInMethods(req.auth.token));
  });

  // the phone app names its way back (AppReturnBody); the web app sends no body and comes back to its security page
  app.post('/api/v1/account/sign-in-methods/google', async (req, reply) => {
    if (!req.auth) return problem(req, reply, 401, 'unauthenticated', 'Sign in required');
    const body = optionalAppReturn(req.body);
    if (!body.success) return invalid(req, reply);
    return send(req, reply, await account.startGoogleLink(req.auth.token, body.data));
  });

  app.delete('/api/v1/account/sign-in-methods/google', async (req, reply) => {
    if (!req.auth) return problem(req, reply, 401, 'unauthenticated', 'Sign in required');
    return send(req, reply, await account.unlinkGoogle(req.auth.token));
  });
}

/** The consents of the account (D15): read them, give or withdraw one; the channel comes from the client platform. */
function registerConsentRoutes(app: FastifyInstance, { account }: AccountDeps): void {
  app.get('/api/v1/account/consents', async (req, reply) => {
    if (!req.auth) return problem(req, reply, 401, 'unauthenticated', 'Sign in required');
    return send(req, reply, await account.consents(req.auth.token));
  });

  app.post('/api/v1/account/consents', async (req, reply) => {
    if (!req.auth) return problem(req, reply, 401, 'unauthenticated', 'Sign in required');
    const body = ConsentBody.safeParse(req.body);
    if (!body.success) return invalid(req, reply);
    const channel = consentChannel(req.headers['x-client-platform']);
    return send(req, reply, await account.decideConsent(req.auth.token, { ...body.data, channel }));
  });
}

function registerDeletionRoute(
  app: FastifyInstance,
  { account, endAllSessions }: AccountDeps,
): void {
  // an account without a password confirms with Google first; identity binds the proof to this session's token
  app.post('/api/v1/account/deletion/reauthentication', async (req, reply) => {
    if (!req.auth) return problem(req, reply, 401, 'unauthenticated', 'Sign in required');
    const body = optionalAppReturn(req.body);
    if (!body.success) return invalid(req, reply);
    return send(req, reply, await account.startReauthentication(req.auth.token, body.data));
  });

  // POST, not DELETE with a body: some proxies drop DELETE bodies, and the password must arrive
  app.post('/api/v1/account/deletion', async (req, reply) => {
    if (!req.auth) return problem(req, reply, 401, 'unauthenticated', 'Sign in required');
    const body = DeleteAccountBody.safeParse(req.body);
    if (!body.success) return invalid(req, reply);
    const outcome = await account.deleteAccount(req.auth.token, body.data.password);
    if (outcome.ok) {
      req.log.info({ userId: req.auth.userId }, 'account deletion accepted');
      await endAllSessions(req, reply);
    }
    return send(req, reply, outcome);
  });
}

function registerExportRoute(app: FastifyInstance, { export: exporter }: AccountDeps): void {
  app.get('/api/v1/account/export', async (req, reply) => {
    if (!req.auth) return problem(req, reply, 401, 'unauthenticated', 'Sign in required');
    const gate = await exporter.allowed(req.auth.userId);
    if (!gate.ok) {
      reply.header('retry-after', String(gate.retryAfterSeconds));
      return problem(req, reply, 429, 'export_rate_limited', 'Too many requests');
    }
    // the audit line: who and when (the request id and time are on every log line), never what
    req.log.info({ userId: req.auth.userId }, 'account data export requested');
    const outcome = await exporter.build(req.auth.userId, req.auth.token);
    if (!outcome.ok) {
      req.log.warn({ userId: req.auth.userId, parts: outcome.parts }, 'account data export failed');
      return send(req, reply, outcome);
    }
    const { file, fileName, short } = outcome.value;
    // the app says so without reading the file: it can be 20 MB
    if (short) reply.header('x-export-short', 'true');
    return reply
      .code(200)
      .header('cache-control', 'no-store')
      .header('content-disposition', `attachment; filename="${fileName}"`)
      .type('application/json')
      .send(JSON.stringify(file));
  });
}

function registerDataAccessRoute(app: FastifyInstance, dataAccess: DataAccessService): void {
  app.get('/api/v1/account/data-access', async (req, reply) => {
    if (!req.auth) return problem(req, reply, 401, 'unauthenticated', 'Sign in required');
    const query = DataAccessQuery.safeParse(req.query);
    if (!query.success) return invalid(req, reply);
    return send(req, reply, await dataAccess.list(req.auth.token, query.data));
  });
}

/** The account and privacy routes: own sessions, password and e-mail changes, "Download my data", "Delete my account" and "Who saw my data". */
export function registerAccountRoutes(app: FastifyInstance, deps: AccountDeps): void {
  registerSessionRoutes(app, deps);
  registerSignInMethodRoutes(app, deps);
  registerChangeRoutes(app, deps);
  registerPhoneRoutes(app, deps);
  registerConsentRoutes(app, deps);
  registerDeletionRoute(app, deps);
  registerExportRoute(app, deps);
  if (deps.dataAccess) registerDataAccessRoute(app, deps.dataAccess);
}
