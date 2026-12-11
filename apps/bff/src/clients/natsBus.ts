import {
  AckPolicy,
  DeliverPolicy,
  jetstream,
  jetstreamManager,
  type JetStreamClient,
} from '@nats-io/jetstream';
import { connect, type NatsConnection } from '@nats-io/transport-node';
import type { BusHandler, FirmEventBus, PortalAccessFeed } from '../models/firmEvents.js';
import type { PortalAccessChanged } from '../models/portal.js';

const PORTAL_STREAM = 'PRACTICE';
const PORTAL_SUBJECT = 'practice.portal.access_changed.v1';
/** One durable consumer shared by every BFF replica: each portal access change is applied once, to Redis. */
const PORTAL_CONSUMER = 'bff-portal-access';
const RETRY_MS = 30_000;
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
 * The BFF's NATS JetStream reader. Firm events: one ordered (ephemeral) consumer per stream and replica, new messages
 * only, so every replica sees every event for its own open streams. Portal access: one durable consumer for all
 * replicas, from the start of the stream, acknowledged after the store applied it.
 */
export class NatsFirmBus implements FirmEventBus, PortalAccessFeed {
  private closed = false;

  private constructor(
    private readonly nc: NatsConnection,
    private readonly js: JetStreamClient,
    private readonly log: BusLogger,
  ) {}

  static async connect(servers: string, log: BusLogger): Promise<NatsFirmBus> {
    const nc = await connect({
      servers,
      name: 'bff',
      maxReconnectAttempts: -1,
      waitOnFirstConnect: true,
    });
    return new NatsFirmBus(nc, jetstream(nc), log);
  }

  async subscribe(streams: string[], handler: BusHandler): Promise<void> {
    await Promise.all(streams.map((stream) => this.follow(stream, handler)));
  }

  /** Reads one stream; a stream that does not exist yet (its service never started) is tried again later. */
  private async follow(stream: string, handler: BusHandler): Promise<void> {
    try {
      const consumer = await this.js.consumers.get(stream, { deliver_policy: DeliverPolicy.New });
      const messages = await consumer.consume();
      void (async () => {
        for await (const m of messages) handler(m.subject, parsed(m.data));
      })();
    } catch (e) {
      this.log({ msg: 'firm event stream not readable, retrying', stream, err: errName(e) });
      if (!this.closed) setTimeout(() => void this.follow(stream, handler), RETRY_MS).unref();
    }
  }

  async consumePortalAccess(apply: (event: PortalAccessChanged) => Promise<void>): Promise<void> {
    try {
      const jsm = await jetstreamManager(this.nc);
      await jsm.consumers.add(PORTAL_STREAM, {
        durable_name: PORTAL_CONSUMER,
        filter_subject: PORTAL_SUBJECT,
        ack_policy: AckPolicy.Explicit,
        deliver_policy: DeliverPolicy.All,
        ack_wait: 30 * SECOND_NS,
        max_deliver: 5,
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
            m.nak(5000);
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
