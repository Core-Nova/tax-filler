import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { RecordCall } from '../clients/records.js';
import {
  DeviceBody,
  FirmDefaultsBody,
  InboxQuery,
  MuteBody,
  MuteParams,
  PreferencesBody,
  RecordIdParams,
  UrgentOnlyBody,
} from '../schemas/firm.js';
import { EmailPreferencesBody } from '../schemas/emailPreferences.js';
import { TextSettingsBody } from '../schemas/textPreferences.js';
import { passCall, type RecordProxy } from '../services/records.js';
import { upstreamOr502 } from './firmContext.js';
import { invalid, problem } from './problem.js';

const notFound = (req: FastifyRequest, reply: FastifyReply) =>
  problem(req, reply, 404, 'not_found', 'Not found');

/** One call to notification-service with the caller's own token; no session is 401, no answer 502. */
function senderOf(records: RecordProxy) {
  return (req: FastifyRequest, reply: FastifyReply, call: RecordCall) => {
    const token = req.auth?.token;
    if (!token) return problem(req, reply, 401, 'unauthenticated', 'Sign in required');
    return upstreamOr502(req, reply, () => passCall(records, 'notification', token, call));
  };
}

type Send = ReturnType<typeof senderOf>;

/** Mutes and "urgent only" of the caller in the firm of their token (AF20); the firm is never a request field. */
function registerControlRoutes(app: FastifyInstance, send: Send, base: string): void {
  app.get(`${base}/controls`, async (req, reply) =>
    send(req, reply, { method: 'GET', path: '/v1/notifications/controls', headers: {} }),
  );

  app.put(`${base}/controls/urgent-only`, async (req, reply) => {
    const body = UrgentOnlyBody.safeParse(req.body);
    if (!body.success) return invalid(req, reply);
    return send(req, reply, {
      method: 'PUT',
      path: '/v1/notifications/controls/urgent-only',
      body: body.data,
      headers: {},
    });
  });

  app.put(`${base}/controls/mutes`, async (req, reply) => {
    const body = MuteBody.safeParse(req.body);
    if (!body.success) return invalid(req, reply);
    return send(req, reply, {
      method: 'PUT',
      path: '/v1/notifications/controls/mutes',
      body: body.data,
      headers: {},
    });
  });

  app.delete(`${base}/controls/mutes/:kind/:sourceId`, async (req, reply) => {
    const params = MuteParams.safeParse(req.params);
    if (!params.success) return notFound(req, reply);
    return send(req, reply, {
      method: 'DELETE',
      path: `/v1/notifications/controls/mutes/${params.data.kind}/${params.data.sourceId}`,
      headers: {},
    });
  });
}

/**
 * The firm's defaults for the notification grid (AF20): read with `firm.read`, changed with `firm.manage`, both checked
 * by notification-service against the caller's token; the firm is the token's `ws`.
 */
function registerFirmDefaultRoutes(app: FastifyInstance, send: Send, base: string): void {
  app.get(`${base}/firm-defaults`, async (req, reply) =>
    send(req, reply, { method: 'GET', path: '/v1/notifications/firm-defaults', headers: {} }),
  );

  app.put(`${base}/firm-defaults`, async (req, reply) => {
    const body = FirmDefaultsBody.safeParse(req.body);
    if (!body.success) return invalid(req, reply);
    return send(req, reply, {
      method: 'PUT',
      path: '/v1/notifications/firm-defaults',
      body: body.data,
      headers: {},
    });
  });
}

/**
 * The person's e-mail per category (U11): reminders and the digest can be switched off, security and transactional mail
 * cannot. notification-service answers 404 while the flag `notifications.email_unsubscribe` is off; that is relayed.
 */
function registerEmailPreferenceRoutes(app: FastifyInstance, send: Send, base: string): void {
  app.get(`${base}/email-preferences`, async (req, reply) =>
    send(req, reply, { method: 'GET', path: '/v1/email-preferences', headers: {} }),
  );

  app.put(`${base}/email-preferences`, async (req, reply) => {
    const body = EmailPreferencesBody.safeParse(req.body);
    if (!body.success) return invalid(req, reply);
    return send(req, reply, {
      method: 'PUT',
      path: '/v1/email-preferences',
      body: body.data,
      headers: {},
    });
  });
}

/**
 * The person's text settings (AF21): the Viber opt-in and the stop switch of their verified number. The number itself never
 * passes here; notification-service asks identity for it with the caller's token.
 */
function registerTextSettingRoutes(app: FastifyInstance, send: Send, base: string): void {
  app.get(`${base}/preferences/texts`, async (req, reply) =>
    send(req, reply, { method: 'GET', path: '/v1/notifications/preferences/texts', headers: {} }),
  );

  app.put(`${base}/preferences/texts`, async (req, reply) => {
    const body = TextSettingsBody.safeParse(req.body);
    if (!body.success) return invalid(req, reply);
    return send(req, reply, {
      method: 'PUT',
      path: '/v1/notifications/preferences/texts',
      body: body.data,
      headers: {},
    });
  });
}

/**
 * The signed-in person's own notification settings, devices and in-app notices (AF19, AF20, O06): passed to
 * notification-service with the caller's token under [base] (`/api/firm/v1/notifications` for a firm member,
 * `/api/v1/notifications` for any signed-in person). The service answers for the caller only; nothing here names
 * another person. Writes are covered by the session's CSRF check.
 */
export function registerNotificationRoutes(
  app: FastifyInstance,
  records: RecordProxy,
  base: string,
): void {
  const send = senderOf(records);

  app.get(`${base}/preferences`, async (req, reply) =>
    send(req, reply, { method: 'GET', path: '/v1/notifications/preferences', headers: {} }),
  );

  app.put(`${base}/preferences`, async (req, reply) => {
    const body = PreferencesBody.safeParse(req.body);
    if (!body.success) return invalid(req, reply);
    return send(req, reply, {
      method: 'PUT',
      path: '/v1/notifications/preferences',
      body: body.data,
      headers: {},
    });
  });

  registerControlRoutes(app, send, base);
  if (!base.startsWith('/api/firm/')) registerEmailPreferenceRoutes(app, send, base);
  if (!base.startsWith('/api/firm/')) registerTextSettingRoutes(app, send, base);
  if (base.startsWith('/api/firm/')) registerFirmDefaultRoutes(app, send, base);

  app.get(`${base}/devices`, async (req, reply) =>
    send(req, reply, { method: 'GET', path: '/v1/notifications/devices', headers: {} }),
  );

  app.post(`${base}/devices`, async (req, reply) => {
    const body = DeviceBody.safeParse(req.body);
    if (!body.success) return invalid(req, reply);
    return send(req, reply, {
      method: 'POST',
      path: '/v1/notifications/devices',
      body: body.data,
      headers: {},
    });
  });

  app.delete(`${base}/devices/:id`, async (req, reply) => {
    const params = RecordIdParams.safeParse(req.params);
    if (!params.success) return notFound(req, reply);
    return send(req, reply, {
      method: 'DELETE',
      path: `/v1/notifications/devices/${params.data.id}`,
      headers: {},
    });
  });

  app.get(`${base}/inbox`, async (req, reply) => {
    const query = InboxQuery.safeParse(req.query);
    if (!query.success) return invalid(req, reply);
    const path = query.data.limit
      ? `/v1/notifications/inbox?limit=${query.data.limit}`
      : '/v1/notifications/inbox';
    return send(req, reply, { method: 'GET', path, headers: {} });
  });

  app.post(`${base}/inbox/:id/read`, async (req, reply) => {
    const params = RecordIdParams.safeParse(req.params);
    if (!params.success) return notFound(req, reply);
    return send(req, reply, {
      method: 'POST',
      path: `/v1/notifications/inbox/${params.data.id}/read`,
      headers: {},
    });
  });
}

/** `/api/v1/notifications/...`: the same routes for a person with no firm (the account's own notices, O05, O06). */
export function registerAccountNotificationRoutes(
  app: FastifyInstance,
  records: RecordProxy,
): void {
  registerNotificationRoutes(app, records, '/api/v1/notifications');
}
