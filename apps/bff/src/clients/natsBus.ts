import {
  AckPolicy,
  DeliverPolicy,
  jetstream,
  jetstreamManager,
  type JetStreamClient,
} from '@nats-io/jetstream';
import { connect, type ConnectionOptions, type NatsConnection } from '@nats-io/transport-node';
import type { BusHandler, FirmEventBus, PortalAccessFeed } from '../models/firmEvents.js';
import type { PortalAccessChanged } from '../models/portal.js';

const PORTAL_STREAM = 'PRACTICE';
const PORTAL_SUBJECT = 'practice.portal.access_changed.v1';
/** One durable consumer shared by every BFF replica: each portal access change is applied once, to Redis. */
const PORTAL_CONSUMER = 'bff-portal-access';
const RETRY_MS = 30_000;
/** Waits between the tries of one event; the last one repeats. Never given up: a lost event would leave old rights. */
const BACKOFF_MS = [5_000, 30_000, 120_000, 600_000];
/** The wait after failed delivery number `delivery` (from 1). */
export const retryDelay = (delivery: number): number =>
  BACKOFF_MS[Math.min(Math.max(delivery, 1), BACKOFF_MS.length) - 1] ?? RETRY_MS;

/** The BFF's NATS user (P06a); empty user: anonymous. */
export interface NatsAuth {
  user: string;
  password: string;
}

/**
 * Connection options. With a user: its password and its own reply inbox `_INBOX.<user>`, the only inbox the server lets
 * it subscribe to (so no service reads another's replies).
 */
export function connectionOptions(servers: string, auth: NatsAuth): ConnectionOptions {
  const options: ConnectionOptions = {
    servers,
    name: 'bff',
    maxReconnectAttempts: -1,
    waitOnFirstConnect: true,
  };
  if (!auth.user) return options;
  return { ...options, user: auth.user, pass: auth.password, inboxPrefix: `_INBOX.${auth.user}` };
}
const SECOND_NS = 1_000_000_000;

/** Logs a stream name and an error name only (never a payload). */
export type BusLogger = (entry: { msg: string; stream: string; err?: string }) => void;

const errName = (e: unknown) => (e instanceof Error ? e.name : 'Error');

function parsed(data: Uint8Array): unknown {
  try {
    return JSON.parse(new TextDecoder().decode(data));
  } catch {
    return undefined;
  }
}

/**
 * The BFF's NATS reader. Firm events: a plain subscription per subject and replica, new messages only, so every replica
 * sees every event for its own open streams (P06a: not an ordered JetStream consumer, whose random name would need a
 * permission to pull from any consumer of the stream). Portal access: one durable consumer for all replicas, from the
 * start of the stream, acknowledged after the store applied it and retried until it does.
 */
export class NatsFirmBus implements FirmEventBus, PortalAccessFeed {
  private closed = false;

  private constructor(
    private readonly nc: NatsConnection,
    private readonly js: JetStreamClient,
    private readonly log: BusLogger,
  ) {}

  static async connect(servers: string, log: BusLogger, auth: NatsAuth): Promise<NatsFirmBus> {
    const nc = await connect(connectionOptions(servers, auth));
    return new NatsFirmBus(nc, jetstream(nc), log);
  }

  subscribe(subjects: string[], handler: BusHandler): Promise<void> {
    for (const subject of subjects) {
      const sub = this.nc.subscribe(subject);
      void (async () => {
        for await (const m of sub) handler(m.subject, parsed(m.data));
      })();
    }
    return Promise.resolve();
  }

  async consumePortalAccess(apply: (event: PortalAccessChanged) => Promise<void>): Promise<void> {
    try {
      const jsm = await jetstreamManager(this.nc);
      // add or update: a consumer an earlier release created takes these settings too
      await jsm.consumers.addOrUpdate(PORTAL_STREAM, {
        durable_name: PORTAL_CONSUMER,
        filter_subject: PORTAL_SUBJECT,
        ack_policy: AckPolicy.Explicit,
        deliver_policy: DeliverPolicy.All,
        ack_wait: 30 * SECOND_NS,
        max_deliver: -1,
      });
      const consumer = await this.js.consumers.get(PORTAL_STREAM, PORTAL_CONSUMER);
      const messages = await consumer.consume();
      void (async () => {
        for await (const m of messages) {
          try {
            await apply(parsed(m.data) as PortalAccessChanged);
            m.ack();
          } catch (e) {
            this.log({
              msg: 'portal access event not applied',
              stream: PORTAL_STREAM,
              err: errName(e),
            });
            m.nak(retryDelay(m.info.deliveryCount));
          }
        }
      })();
    } catch (e) {
      this.log({
        msg: 'portal access stream not readable, retrying',
        stream: PORTAL_STREAM,
        err: errName(e),
      });
      if (!this.closed) setTimeout(() => void this.consumePortalAccess(apply), RETRY_MS).unref();
    }
  }

  async close(): Promise<void> {
    this.closed = true;
    await this.nc.drain();
  }
}
