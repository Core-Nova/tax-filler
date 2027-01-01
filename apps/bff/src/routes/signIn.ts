import type { FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { uuid } from '../schemas/formats.js';
import { type AppContext, destroySession, safeEqual } from '../appShared.js';
import { sessionCookieName } from '../config.js';
import { consentChannel } from '../models/account.js';
import { newPkce, signInLanguage } from '../oidc.js';
import { type Session, randomId } from '../session.js';
import { describeMe } from '../services/bootstrap.js';
import { problem } from './problem.js';

const LOGIN_COOKIE = 'tf_login';
const LOGIN_TTL_SECONDS = 600;

const CallbackQuery = z.object({ code: z.string().min(1).max(2048), state: z.string().min(1) });

/** V42: the only place a sign-in may be asked to return to besides the app's start: the confirmation of one purchase. */
const ConfirmationReturn = uuid();

function confirmationOf(query: unknown): { confirmation?: string } {
  const parsed = ConfirmationReturn.safeParse((query as { confirmation?: unknown }).confirmation);
  return parsed.success ? { confirmation: parsed.data } : {};
}

const Register = z.object({
  email: z.email().max(254),
  password: z.string().min(1).max(128),
  acceptTerms: z.boolean().optional(),
});

const VerifyEmail = z.object({ token: z.string().min(1).max(200) });

async function login(ctx: AppContext, req: FastifyRequest, reply: FastifyReply) {
  const { store, oidc, now, cookieOptions } = ctx;
  const state = randomId(24);
  const { verifier, challenge } = newPkce();
  const attempt = { verifier, createdAt: now(), ...confirmationOf(req.query) };
  await store.putLogin(state, attempt, LOGIN_TTL_SECONDS);
  // binds the attempt to this browser, so a link prepared elsewhere cannot complete here
  reply.setCookie(LOGIN_COOKIE, state, {
    ...cookieOptions,
    path: '/api/v1/auth',
    maxAge: LOGIN_TTL_SECONDS,
  });
  // the app's language goes on as OIDC ui_locales, so the sign-in page opens in it
  const uiLocales = signInLanguage((req.query as { ui_locales?: unknown }).ui_locales);
  return reply.redirect(oidc.authorizeUrl(state, challenge, uiLocales));
}

/** Exchanges the code for tokens and builds the new session; throws when the code or token is refused. */
async function sessionFromCode(ctx: AppContext, code: string, verifier: string): Promise<Session> {
  const { oidc, now } = ctx;
  const tokens = await oidc.exchangeCode(code, verifier);
  const identity = await oidc.verifyAccessToken(tokens.accessToken);
  return {
    id: randomId(), // always a new id at sign-in: an id planted beforehand is useless
    userId: identity.userId,
    roles: identity.roles,
    accessToken: tokens.accessToken,
    refreshToken: tokens.refreshToken,
    accessExpiresAt: now() + tokens.expiresInSeconds * 1000,
    csrfToken: randomId(24),
    createdAt: now(),
    lastSeenAt: now(),
    ...(identity.sid ? { sid: identity.sid } : {}),
  };
}

async function callback(ctx: AppContext, req: FastifyRequest, reply: FastifyReply) {
  const { store, config, cookieOptions, idleSeconds } = ctx;
  // named here from the configuration, so the cookie register check can read which cookie this sets
  const cookieName = sessionCookieName(config);
  const parsed = CallbackQuery.safeParse(req.query);
  const bound = req.cookies[LOGIN_COOKIE];
  reply.clearCookie(LOGIN_COOKIE, { ...cookieOptions, path: '/api/v1/auth' });
  if (!parsed.success || !bound || !safeEqual(bound, parsed.data.state)) {
    return problem(req, reply, 400, 'login_state_invalid', 'Sign-in could not be completed');
  }
  const attempt = await store.takeLogin(parsed.data.state);
  if (!attempt) {
    return problem(req, reply, 400, 'login_state_invalid', 'Sign-in could not be completed');
  }

  let session: Session;
  try {
    session = await sessionFromCode(ctx, parsed.data.code, attempt.verifier);
  } catch (e) {
    req.log.warn({ err: (e as Error).message }, 'code exchange failed');
    return problem(req, reply, 400, 'login_failed', 'Sign-in could not be completed');
  }

  const previous = req.cookies[cookieName];
  if (previous) await store.delete(previous);
  await store.set(session, idleSeconds);
  reply.setCookie(cookieName, session.id, cookieOptions);
  if (!attempt.confirmation) return reply.redirect(config.APP_URL);
  const account = `${config.APP_URL.replace(/\/$/, '')}/account`;
  return reply.redirect(`${account}?confirmation=${attempt.confirmation}`);
}

async function logout(ctx: AppContext, req: FastifyRequest, reply: FastifyReply) {
  if (req.auth?.via !== 'cookie') return reply.code(204).send();
  const { session, token } = req.auth;
  // identity's side of this sign-in ends too: its refresh token, its entry under "Your devices" and identity's browser
  // session of it (single sign-on; identity refuses that browser session from then on). Tried twice; the BFF session
  // goes either way, and with it the only copy of the refresh token
  if (session?.sid && ctx.deps.account) {
    const ended = await ctx.deps.account.account
      .endSignIn(token, session.sid)
      .catch(() => undefined);
    if (!ended?.ok)
      req.log.warn({ userId: req.auth.userId }, 'identity session not ended at sign-out');
  }
  await destroySession(ctx, reply, session?.id);
  return reply.code(204).send();
}

async function register(ctx: AppContext, req: FastifyRequest, reply: FastifyReply) {
  const parsed = Register.safeParse(req.body);
  if (!parsed.success) {
    return problem(req, reply, 400, 'validation_failed', 'Some fields are not valid');
  }
  const { email, password, acceptTerms } = parsed.data;
  const channel = consentChannel(req.headers['x-client-platform']);
  const res = await ctx.oidc.register(
    email,
    password,
    acceptTerms === undefined ? undefined : { acceptTerms, channel },
    req.ip,
  );
  if (res.status === 202) return reply.code(202).send({ status: 'verification_sent' });
  const code = (res.body as { code?: string } | undefined)?.code;
  if (res.status === 400 && code === 'weak_password') {
    return problem(req, reply, 400, 'weak_password', 'Choose a longer or less common password');
  }
  if (res.status === 400 && code === 'terms_not_accepted') {
    return problem(req, reply, 400, 'terms_not_accepted', 'Accept the terms to create an account');
  }
  if (res.status === 400) {
    return problem(req, reply, 400, 'validation_failed', 'Some fields are not valid');
  }
  return problem(req, reply, 502, 'upstream_error', 'Please try again');
}

async function verifyEmail(ctx: AppContext, req: FastifyRequest, reply: FastifyReply) {
  const parsed = VerifyEmail.safeParse(req.body);
  if (!parsed.success) {
    return problem(req, reply, 400, 'validation_failed', 'Some fields are not valid');
  }
  const res = await ctx.oidc.verifyEmail(parsed.data.token);
  if (res.status === 204) return reply.code(204).send();
  if (res.status === 400) {
    return problem(req, reply, 400, 'invalid_or_expired_link', 'This link is not valid any more');
  }
  return problem(req, reply, 502, 'upstream_error', 'Please try again');
}

async function me(ctx: AppContext, req: FastifyRequest, reply: FastifyReply) {
  if (!req.auth) return problem(req, reply, 401, 'unauthenticated', 'Sign in required');
  return describeMe(req.auth, ctx.maxMs, ctx.deps.delegation?.acting);
}

/** Sign-in, sign-out, registration, e-mail verification and `GET /api/v1/me`. */
export function registerSignInRoutes(ctx: AppContext): void {
  const { app } = ctx;
  app.get('/api/v1/auth/login', async (req, reply) => login(ctx, req, reply));
  app.get('/api/v1/auth/callback', async (req, reply) => callback(ctx, req, reply));
  app.post('/api/v1/auth/logout', async (req, reply) => logout(ctx, req, reply));
  app.post('/api/v1/auth/register', async (req, reply) => register(ctx, req, reply));
  app.post('/api/v1/auth/verify-email', async (req, reply) => verifyEmail(ctx, req, reply));
  app.get('/api/v1/me', async (req, reply) => me(ctx, req, reply));
}
