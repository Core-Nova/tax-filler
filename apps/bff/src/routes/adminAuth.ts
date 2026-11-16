import { timingSafeEqual } from 'node:crypto';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { type Config, adminCookieName } from '../config.js';
import type { Session } from '../session.js';
import type { AdminSessionService } from '../services/adminSession.js';
import { problem } from './problem.js';

declare module 'fastify' {
  interface FastifyRequest {
    /** The signed-in admin; set by the admin routes' own authentication, never by the taxpayer one. */
    admin?: { session: Session };
  }
}

const LOGIN_COOKIE = 'tf_admin_login';
const LOGIN_PATH = '/api/admin/auth';
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
const CallbackQuery = z.object({ code: z.string().min(1).max(2048), state: z.string().min(1) });

function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

export function adminCookieOptions(config: Config) {
  return {
    httpOnly: true,
    secure: config.COOKIE_SECURE,
    sameSite: 'lax' as const,
    path: '/',
  };
}

/** `/api/admin/auth/login` and `/callback`: the OIDC code flow as client `taxfiller-admin`. */
export function registerAdminLogin(
  app: FastifyInstance,
  config: Config,
  sessions: AdminSessionService,
): void {
  const options = adminCookieOptions(config);
  const cookieName = adminCookieName(config);
  const loginCookie = { ...options, path: LOGIN_PATH };

  app.get('/api/admin/auth/login', async (_req, reply) => {
    const { state, url } = await sessions.begin();
    // binds the attempt to this browser, so a link prepared elsewhere cannot complete here
    reply.setCookie(LOGIN_COOKIE, state, { ...loginCookie, maxAge: 600 });
    return reply.redirect(url);
  });

  app.get('/api/admin/auth/callback', async (req, reply) => {
    const parsed = CallbackQuery.safeParse(req.query);
    const bound = req.cookies[LOGIN_COOKIE];
    reply.clearCookie(LOGIN_COOKIE, loginCookie);
    if (!parsed.success || !bound || !safeEqual(bound, parsed.data.state)) {
      return problem(req, reply, 400, 'login_state_invalid', 'Sign-in could not be completed');
    }
    const result = await sessions.complete(parsed.data.code, parsed.data.state);
    if (!result.ok) {
      const target = new URL('/', config.ADMIN_APP_ORIGIN);
      target.searchParams.set('signin_error', result.reason);
      return reply.redirect(target.toString());
    }
    await sessions.destroy(req.cookies[cookieName]);
    reply.setCookie(cookieName, result.session.id, options);
    return reply.redirect(config.ADMIN_APP_ORIGIN);
  });
}

/** The admin session check every other admin route runs: cookie, live session, CSRF on changes. */
export function adminAuthHook(config: Config, sessions: AdminSessionService) {
  const cookieName = adminCookieName(config);
  return async (req: FastifyRequest, reply: FastifyReply) => {
    const id = req.cookies[cookieName];
    const session = id ? await sessions.authenticate(id) : undefined;
    if (!session) {
      if (id) reply.clearCookie(cookieName, adminCookieOptions(config));
      return problem(req, reply, 401, 'unauthenticated', 'Sign in required');
    }
    req.admin = { session };
    if (SAFE_METHODS.has(req.method)) return;
    const sent = req.headers['x-csrf-token'];
    if (typeof sent !== 'string' || !safeEqual(sent, session.csrfToken)) {
      return problem(req, reply, 403, 'csrf_token_invalid', 'Request could not be verified');
    }
  };
}

/** `/api/admin/me` and `/api/admin/auth/logout`; both need a session. */
export function registerAdminSessionRoutes(
  app: FastifyInstance,
  config: Config,
  sessions: AdminSessionService,
): void {
  const maxMs = config.ADMIN_SESSION_MAX_HOURS * 3600 * 1000;

  app.get('/api/admin/me', async (req) => {
    const session = (req.admin as { session: Session }).session;
    return {
      user: { id: session.userId },
      roles: session.roles,
      // the browser sends this back in the x-csrf-token header on changing requests
      csrfToken: session.csrfToken,
      sessionExpiresAt: new Date(session.createdAt + maxMs).toISOString(),
    };
  });

  app.post('/api/admin/auth/logout', async (req, reply) => {
    await sessions.destroy(req.admin?.session.id);
    reply.clearCookie(adminCookieName(config), adminCookieOptions(config));
    return reply.code(204).send();
  });
}
