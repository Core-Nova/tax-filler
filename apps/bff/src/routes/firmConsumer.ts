import type { FastifyInstance, FastifyRequest } from 'fastify';
import { IfMatch, RecordIdParams } from '../schemas/firm.js';
import { LegalDetailsBody, SettlementBody } from '../schemas/firmConsumer.js';
import { passCall, type RecordProxy } from '../services/records.js';
import { callerOf, upstreamOr502 } from './firmContext.js';
import { invalid, problem } from './problem.js';

const DETAILS = '/api/firm/v1/settings/legal-details';

const practice = (
  records: RecordProxy,
  req: FastifyRequest,
  call: Parameters<typeof passCall>[3],
) => passCall(records, 'practice', callerOf(req).token, call);

/** V45: the firm's legal details (`firm.read`; `firm.manage` and `If-Match` to change once they exist). */
function registerDetailsRoutes(app: FastifyInstance, records: RecordProxy): void {
  app.get(DETAILS, async (req, reply) =>
    upstreamOr502(req, reply, () =>
      practice(records, req, { method: 'GET', path: '/v1/firm-legal-details', headers: {} }),
    ),
  );

  app.put(DETAILS, async (req, reply) => {
    const body = LegalDetailsBody.safeParse(req.body);
    const header = req.headers['if-match'];
    const ifMatch = header === undefined ? undefined : IfMatch.safeParse(header);
    if (!body.success || ifMatch?.success === false) return invalid(req, reply);
    return upstreamOr502(req, reply, () =>
      practice(records, req, {
        method: 'PUT',
        path: '/v1/firm-legal-details',
        headers: ifMatch?.data ? { 'if-match': ifMatch.data } : {},
        body: body.data,
      }),
    );
  });
}

/** A read of one record by id, passed to practice-service; never cached. */
function registerRead(
  app: FastifyInstance,
  records: RecordProxy,
  path: string,
  upstream: (id: string) => string,
): void {
  app.get(path, async (req, reply) => {
    const params = RecordIdParams.safeParse(req.params);
    if (!params.success) return problem(req, reply, 404, 'not_found', 'Not found');
    reply.header('cache-control', 'no-store');
    return upstreamOr502(req, reply, () =>
      practice(records, req, {
        method: 'GET',
        path: upstream(encodeURIComponent(params.data.id)),
        headers: {},
      }),
    );
  });
}

/**
 * The firm's side of what a client is shown (V44, V45): the legal details, the text of a power of attorney for members,
 * a private person's contract and the settlement after a withdrawal. practice-service decides with the member's token.
 */
export function registerFirmConsumerRoutes(app: FastifyInstance, records: RecordProxy): void {
  registerDetailsRoutes(app, records);

  registerRead(app, records, '/api/firm/v1/poas/:id/text', (id) => `/v1/poas/${id}/text`);
  registerRead(
    app,
    records,
    '/api/firm/v1/proposals/:id/consumer-contract',
    (id) => `/v1/proposals/${id}/consumer-contract`,
  );

  app.post('/api/firm/v1/proposals/:id/consumer-contract/settlement', async (req, reply) => {
    const params = RecordIdParams.safeParse(req.params);
    if (!params.success) return problem(req, reply, 404, 'not_found', 'Not found');
    const body = SettlementBody.safeParse(req.body);
    if (!body.success) return invalid(req, reply);
    return upstreamOr502(req, reply, () =>
      practice(records, req, {
        method: 'POST',
        path: `/v1/proposals/${encodeURIComponent(params.data.id)}/consumer-contract/settlement`,
        headers: {},
        body: body.data,
      }),
    );
  });
}
