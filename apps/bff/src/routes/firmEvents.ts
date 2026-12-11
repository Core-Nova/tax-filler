import type { ServerResponse } from 'node:http';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { LastEventId } from '../schemas/portal.js';
import { tokenExpiresAt } from '../services/firmClaims.js';
import type { FirmEventHub } from '../services/firmEvents.js';
import { callerOf } from './firmContext.js';

export interface FirmEventDeps {
  hub: FirmEventHub;
  /** Heartbeat comment every 25 s (the gateway's idle timeout is 60 s). */
  heartbeatMs?: number;
  now?: () => number;
}

const HEARTBEAT_MS = 25_000;
/** The longest a stream stays open when the token names no expiry. */
const MAX_OPEN_MS = 15 * 60_000;

/** One open response: writes frames until it ends, then stops its timers and leaves the hub. */
class EventStream {
  private closed = false;
  private readonly timers: NodeJS.Timeout[] = [];
  unsubscribe: () => void = () => {};

  constructor(private readonly raw: ServerResponse) {}

  start(heartbeatMs: number, openMs: number): void {
    this.timers.push(setInterval(() => this.raw.write(':hb\n\n'), heartbeatMs));
    this.timers.push(setTimeout(() => this.end(), Math.max(openMs, 0)));
  }

  send(frame: string): void {
    if (!this.closed) this.raw.write(frame);
  }

  end(): void {
    if (this.closed) return;
    this.closed = true;
    for (const t of this.timers) clearTimeout(t);
    this.unsubscribe();
    this.raw.end();
  }
}

function openResponse(req: FastifyRequest, reply: FastifyReply): ServerResponse {
  reply.hijack();
  const raw = reply.raw;
  raw.writeHead(200, {
    ...(reply.getHeaders() as Record<string, string>),
    'content-type': 'text/event-stream; charset=utf-8',
    'cache-control': 'no-store',
    'x-accel-buffering': 'no',
    'x-content-type-options': 'nosniff',
    'x-request-id': req.id,
    connection: 'keep-alive',
  });
  raw.write('retry: 3000\n\n');
  return raw;
}

/**
 * `GET /api/firm/v1/events` (bff-firm.yaml): a server-sent event stream of `{type, id}` for the member's firm. The
 * firm gate has run. The stream ends when the access token expires (the client reconnects with `Last-Event-ID` and gets
 * a fresh token through its session) or when the member is deactivated. Buffering is off for proxies that honour
 * `X-Accel-Buffering`.
 */
export function registerFirmEventRoute(app: FastifyInstance, deps: FirmEventDeps): void {
  const now = deps.now ?? Date.now;
  const heartbeatMs = deps.heartbeatMs ?? HEARTBEAT_MS;

  app.get('/api/firm/v1/events', async (req, reply) => {
    const caller = callerOf(req);
    const last = LastEventId.safeParse(req.headers['last-event-id']);
    const expires = tokenExpiresAt(caller.token) ?? now() + MAX_OPEN_MS;
    const openMs = Math.min(expires - now(), MAX_OPEN_MS);
    const stream = new EventStream(openResponse(req, reply));
    stream.start(heartbeatMs, openMs);
    stream.unsubscribe = deps.hub.subscribe(
      {
        memberId: caller.claims.memberId,
        firmId: caller.claims.firmId,
        token: caller.token,
        send: (frame) => stream.send(frame),
        end: () => stream.end(),
      },
      last.success ? last.data : undefined,
    );
    req.raw.on('close', () => stream.end());
    if (openMs <= 0) stream.end();
  });
}
