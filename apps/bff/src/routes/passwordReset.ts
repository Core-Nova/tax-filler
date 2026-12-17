import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { OidcClient } from '../oidc.js';
import { invalid, problem, upstreamFailure } from './problem.js';

const RequestBody = z.object({ email: z.string().email().max(254) });
const ConfirmBody = z.object({
  token: z.string().min(1).max(200),
  newPassword: z.string().min(1).max(128),
});

/**
 * Password reset, passed on to identity-service (public: no session, no CSRF token).
 * The request answers 202 with the same body for every address and every outcome, so it cannot
 * tell who has an account. The browser's address goes to identity in `X-Client-Ip` (taken from
 * `req.ip`, which follows TRUST_PROXY); a header the browser sends under that name is never
 * forwarded, because the call to identity builds its own headers. No address, token or password
 * is logged.
 */
export function registerPasswordResetRoutes(app: FastifyInstance, oidc: OidcClient): void {
  app.post('/api/v1/auth/password-reset/requests', async (req, reply) => {
    const body = RequestBody.safeParse(req.body);
    if (!body.success) return invalid(req, reply);
    try {
      await oidc.requestPasswordReset(body.data.email, req.ip);
    } catch (e) {
      // the answer stays neutral; the person can ask again
      req.log.warn({ err: (e as Error).message }, 'password reset request failed upstream');
    }
    return reply.code(202).send({ status: 'reset_requested' });
  });

  app.post('/api/v1/auth/password-reset/confirm', async (req, reply) => {
    const body = ConfirmBody.safeParse(req.body);
    if (!body.success) return invalid(req, reply);
    let res: { status: number; body: unknown };
    try {
      res = await oidc.confirmPasswordReset(body.data.token, body.data.newPassword);
    } catch (e) {
      req.log.warn({ err: (e as Error).message }, 'password reset confirm failed upstream');
      return upstreamFailure(req, reply, e, 'upstream_error');
    }
    if (res.status === 204) return reply.code(204).send();
    if (res.status === 400) return mapRefusal(req, reply, res.body);
    return problem(req, reply, 502, 'upstream_error', 'Please try again');
  });
}

function mapRefusal(
  req: Parameters<typeof problem>[0],
  reply: Parameters<typeof problem>[1],
  body: unknown,
) {
  const code = (body as { code?: string } | undefined)?.code;
  if (code === 'invalid_token') {
    return problem(req, reply, 400, 'invalid_token', 'This link is not valid any more');
  }
  if (code === 'weak_password') {
    return problem(req, reply, 400, 'weak_password', 'Choose a longer or less common password');
  }
  return invalid(req, reply);
}
