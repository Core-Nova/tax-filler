import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { RecordCall } from '../services/records.js';
import {
  RecordIdParams,
  StatementImportsQuery,
  StatementMatchConfirmBody,
  StatementMatchesQuery,
  StatementMatchingSettingsBody,
} from '../schemas/firm.js';
import { passCall, type RecordProxy } from '../services/records.js';
import { callerOf, upstreamOr502 } from './firmContext.js';
import { invalid, problem } from './problem.js';

const notFound = (req: FastifyRequest, reply: FastifyReply) =>
  problem(req, reply, 404, 'not_found', 'Not found');

function send(req: FastifyRequest, reply: FastifyReply, records: RecordProxy, call: RecordCall) {
  return upstreamOr502(req, reply, () => passCall(records, 'billing', callerOf(req).token, call));
}

/** `?a=1&b=2` of the defined values (values are checked uuids or enum words), or nothing. */
function suffixOf(values: Record<string, string | undefined>): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(values)) {
    if (value !== undefined) params.set(key, value);
  }
  const text = params.toString();
  return text ? `?${text}` : '';
}

function registerSettingsAndImports(app: FastifyInstance, records: RecordProxy) {
  app.get('/api/firm/v1/statement-matching/settings', async (req, reply) =>
    send(req, reply, records, {
      method: 'GET',
      path: '/v1/statement-matching/settings',
      headers: {},
    }),
  );

  app.put('/api/firm/v1/statement-matching/settings', async (req, reply) => {
    const body = StatementMatchingSettingsBody.safeParse(req.body);
    if (!body.success) return invalid(req, reply);
    const call: RecordCall = {
      method: 'PUT',
      path: '/v1/statement-matching/settings',
      body: body.data,
      headers: {},
    };
    return send(req, reply, records, call);
  });

  app.get('/api/firm/v1/statement-imports', async (req, reply) => {
    const query = StatementImportsQuery.safeParse(req.query);
    if (!query.success) return invalid(req, reply);
    const path = `/v1/statement-imports${suffixOf({ status: query.data.status })}`;
    return send(req, reply, records, { method: 'GET', path, headers: {} });
  });
}

/**
 * Matches between the firm's own bank statement lines and its open invoices (AF41d, billing-service flag
 * `billing.statement_matching`: 404 while off). Passed through with the member's token; billing decides the
 * permission (`invoice.read`, `invoice.issue`, `firm.manage` for the settings) and its problems (400 `not_candidate`,
 * 409, 422, 503 `document_unavailable`) come back unchanged. Nothing of a statement is logged.
 */
export function registerFirmStatementMatchingRoutes(
  app: FastifyInstance,
  records: RecordProxy,
): void {
  registerSettingsAndImports(app, records);

  app.post('/api/firm/v1/statement-imports/:id/proposals', async (req, reply) => {
    const params = RecordIdParams.safeParse(req.params);
    if (!params.success) return notFound(req, reply);
    const path = `/v1/statement-imports/${params.data.id}/proposals`;
    return send(req, reply, records, { method: 'POST', path, headers: {} });
  });

  app.get('/api/firm/v1/statement-matches', async (req, reply) => {
    const query = StatementMatchesQuery.safeParse(req.query);
    if (!query.success) return invalid(req, reply);
    const path = `/v1/statement-matches${suffixOf({ ...query.data })}`;
    return send(req, reply, records, { method: 'GET', path, headers: {} });
  });

  app.post('/api/firm/v1/statement-matches/:id/confirm', async (req, reply) => {
    const params = RecordIdParams.safeParse(req.params);
    if (!params.success) return notFound(req, reply);
    const body = StatementMatchConfirmBody.safeParse(req.body ?? {});
    if (!body.success) return invalid(req, reply);
    const call: RecordCall = {
      method: 'POST',
      path: `/v1/statement-matches/${params.data.id}/confirm`,
      body: body.data,
      headers: {},
    };
    return send(req, reply, records, call);
  });

  app.post('/api/firm/v1/statement-matches/:id/reject', async (req, reply) => {
    const params = RecordIdParams.safeParse(req.params);
    if (!params.success) return notFound(req, reply);
    const path = `/v1/statement-matches/${params.data.id}/reject`;
    return send(req, reply, records, { method: 'POST', path, headers: {} });
  });
}
