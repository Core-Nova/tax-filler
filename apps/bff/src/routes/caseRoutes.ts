import type { FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { uuid } from '../schemas/formats.js';
import { type AppContext, relay, up, withPackLanguages } from '../appShared.js';
import { problem } from './problem.js';

/**
 * Both optional (CY17): a missing country or year is the pack registry's default, which filing-service
 * decides. A lower-case country is accepted and sent in capitals.
 */
const CaseBody = z.object({
  taxYear: z.number().int().min(2020).max(2100).optional(),
  country: z
    .string()
    .regex(/^[A-Za-z]{2}$/)
    .transform((c) => c.toUpperCase())
    .optional(),
});
export const CaseParams = z.object({ id: uuid() });
const AnswerParams = z.object({
  id: uuid(),
  key: z.string().regex(/^[A-Za-z0-9_]{1,40}$/),
});
const AtQuery = z.object({ at: z.string().regex(/^[A-Za-z0-9_]{1,40}$/) });
// `view=block` asks for the desktop block page; any other value is dropped, not an error
const ViewQuery = z.object({ view: z.literal('block') });
/** A body without `value` is passed on without one: filing-service decides. */
const AnswerBody = z.object({ value: z.unknown().optional() });

async function createCase(ctx: AppContext, req: FastifyRequest, reply: FastifyReply) {
  if (!req.auth) return problem(req, reply, 401, 'unauthenticated', 'Sign in required');
  const body = CaseBody.safeParse(req.body ?? {});
  if (!body.success)
    return problem(req, reply, 400, 'validation_failed', 'Some fields are not valid');
  const res = await ctx.filing.createCase(req.auth.token, {
    ...(body.data.country ? { country: body.data.country } : {}),
    ...(body.data.taxYear ? { taxYear: body.data.taxYear } : {}),
  });
  // the registry could not be read: the screen offers "try again" instead of a generic upstream error
  const code = (res.body as { code?: string } | undefined)?.code;
  if (res.status === 503 && code === 'engine_unavailable')
    return problem(req, reply, 503, code, 'Please try again');
  return relay(req, reply, await withPackLanguages(ctx.deps.jurisdictions, req, res));
}

async function listCases(ctx: AppContext, req: FastifyRequest, reply: FastifyReply) {
  if (!req.auth) return problem(req, reply, 401, 'unauthenticated', 'Sign in required');
  return relay(
    req,
    reply,
    await withPackLanguages(
      ctx.deps.jurisdictions,
      req,
      await ctx.filing.listCases(req.auth.token),
    ),
  );
}

async function interview(ctx: AppContext, req: FastifyRequest, reply: FastifyReply) {
  if (!req.auth) return problem(req, reply, 401, 'unauthenticated', 'Sign in required');
  const params = CaseParams.safeParse(req.params);
  if (!params.success) return problem(req, reply, 404, 'case_not_found', 'Not found');
  // an `at` that is not a plausible question key is dropped, not an error
  const at = AtQuery.safeParse(req.query);
  return relay(
    req,
    reply,
    await ctx.filing.interview(
      req.auth.token,
      params.data.id,
      at.success ? at.data.at : undefined,
      ViewQuery.safeParse(req.query).success ? 'block' : undefined,
    ),
  );
}

async function answer(ctx: AppContext, req: FastifyRequest, reply: FastifyReply) {
  if (!req.auth) return problem(req, reply, 401, 'unauthenticated', 'Sign in required');
  const params = AnswerParams.safeParse(req.params);
  const body = AnswerBody.safeParse(req.body);
  if (!params.success) return problem(req, reply, 404, 'case_not_found', 'Not found');
  if (!body.success)
    return problem(req, reply, 400, 'validation_failed', 'Some fields are not valid');
  const ifMatch = typeof req.headers['if-match'] === 'string' ? req.headers['if-match'] : undefined;
  return relay(
    req,
    reply,
    await ctx.filing.answer(
      req.auth.token,
      params.data.id,
      params.data.key,
      body.data.value,
      ViewQuery.safeParse(req.query).success ? { ifMatch, view: 'block' } : { ifMatch },
    ),
  );
}

async function getCase(ctx: AppContext, req: FastifyRequest, reply: FastifyReply) {
  if (!req.auth) return problem(req, reply, 401, 'unauthenticated', 'Sign in required');
  const params = CaseParams.safeParse(req.params);
  if (!params.success) return problem(req, reply, 404, 'case_not_found', 'Not found');
  const found = await up(ctx.filing.getCase(req.auth.token, params.data.id));
  return relay(req, reply, await withPackLanguages(ctx.deps.jurisdictions, req, found));
}

/** Tax cases and the questionnaire: create, list, interview, answer and one case (in this order). */
export function registerCaseRoutes(ctx: AppContext): void {
  const { app } = ctx;
  app.post('/api/v1/cases', async (req, reply) => createCase(ctx, req, reply));
  app.get('/api/v1/cases', async (req, reply) => listCases(ctx, req, reply));
  app.get('/api/v1/cases/:id/interview', async (req, reply) => interview(ctx, req, reply));
  app.put('/api/v1/cases/:id/answers/:key', async (req, reply) => answer(ctx, req, reply));
  app.get('/api/v1/cases/:id', async (req, reply) => getCase(ctx, req, reply));
}
