import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { RecordCall } from '../clients/records.js';
import { passCall, type RecordProxy } from '../services/records.js';
import { callerOf, upstreamOr502 } from './firmContext.js';
import { invalid } from './problem.js';

/** `BrandingUpdate`: the name the firm's clients see and its accent colour; null clears a value. */
const BrandingBody = z
  .object({
    displayName: z.string().max(80).nullable().optional(),
    accentColour: z
      .string()
      .regex(/^#[0-9a-fA-F]{6}$/)
      .nullable()
      .optional(),
  })
  .strict();

/** `BrandingLogoUpload`: a PNG or JPEG as base64 (practice-service checks the bytes, at most 100 KB decoded). */
const LogoBody = z
  .object({
    contentType: z.enum(['image/png', 'image/jpeg']),
    data: z
      .string()
      .min(1)
      .max(140_000)
      .regex(/^[A-Za-z0-9+/]+={0,2}$/),
  })
  .strict();

/** One call to practice-service with the member's token. */
function send(records: RecordProxy, token: string, call: RecordCall) {
  return passCall(records, 'practice', token, call);
}

/**
 * The firm's portal branding (AF27, flag `firm.portal_branding` in practice-service; off: 404): passed to
 * practice-service with the member's token, which decides (`firm.read` to read, `firm.manage` to change) and refuses a
 * colour without AA contrast (400 `low_contrast` on `accentColour`). Its problems come back unchanged.
 */
export function registerFirmBrandingRoutes(app: FastifyInstance, records: RecordProxy): void {
  app.get('/api/firm/v1/branding', async (req, reply) =>
    upstreamOr502(req, reply, () =>
      send(records, callerOf(req).token, { method: 'GET', path: '/v1/firm-branding', headers: {} }),
    ),
  );

  app.put('/api/firm/v1/branding', async (req, reply) => {
    const body = BrandingBody.safeParse(req.body);
    if (!body.success) return invalid(req, reply);
    return upstreamOr502(req, reply, () =>
      send(records, callerOf(req).token, {
        method: 'PUT',
        path: '/v1/firm-branding',
        headers: {},
        body: body.data,
      }),
    );
  });

  app.put('/api/firm/v1/branding/logo', async (req, reply) => {
    const body = LogoBody.safeParse(req.body);
    if (!body.success) return invalid(req, reply);
    return upstreamOr502(req, reply, () =>
      send(records, callerOf(req).token, {
        method: 'PUT',
        path: '/v1/firm-branding/logo',
        headers: {},
        body: body.data,
      }),
    );
  });

  app.delete('/api/firm/v1/branding/logo', async (req, reply) =>
    upstreamOr502(req, reply, () =>
      send(records, callerOf(req).token, {
        method: 'DELETE',
        path: '/v1/firm-branding/logo',
        headers: {},
      }),
    ),
  );
}
