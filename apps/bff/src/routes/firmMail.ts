import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { RecordCall } from '../clients/records.js';
import { FirmMailSettingsBody } from '../schemas/firmMail.js';
import { passCall, type RecordProxy } from '../services/records.js';
import { callerOf, upstreamOr502 } from './firmContext.js';
import { invalid } from './problem.js';

/**
 * The firm's e-mail address and custom domain (AF14, bff-firm.yaml): conversation-service's `/v1/mail-settings`, passed
 * through with the member's token. conversation-service decides (`firm.read` to read, `firm.manage` to change and to
 * run the DNS check) and answers 404 while `firm.mail` is off, which is how the app learns to hide the card.
 */
function passOn(records: RecordProxy, req: FastifyRequest, reply: FastifyReply, call: RecordCall) {
  return upstreamOr502(req, reply, () =>
    passCall(records, 'conversation', callerOf(req).token, call),
  );
}

export function registerFirmMailRoutes(app: FastifyInstance, records: RecordProxy): void {
  app.get('/api/firm/v1/mail-settings', async (req, reply) =>
    passOn(records, req, reply, { method: 'GET', path: '/v1/mail-settings', headers: {} }),
  );

  app.put('/api/firm/v1/mail-settings', async (req, reply) => {
    const body = FirmMailSettingsBody.safeParse(req.body);
    if (!body.success) return invalid(req, reply);
    return passOn(records, req, reply, {
      method: 'PUT',
      path: '/v1/mail-settings',
      body: body.data,
      headers: {},
    });
  });

  app.post('/api/firm/v1/mail-settings/verify', async (req, reply) =>
    passOn(records, req, reply, { method: 'POST', path: '/v1/mail-settings/verify', headers: {} }),
  );
}
