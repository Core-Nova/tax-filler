import { randomUUID } from 'node:crypto';
import { EventEmitter, once } from 'node:events';
import { jetstream, jetstreamManager } from '@nats-io/jetstream';
import { connect } from '@nats-io/transport-node';
import { describe, expect, it } from 'vitest';
import { connectionOptions, NatsFirmBus, retryDelay } from '../src/clients/natsBus.js';
import { loadConfig } from '../src/config.js';
import {
  CHAT_EVENT_SUBJECTS,
  FIRM_EVENT_SUBJECTS,
  FIRM_EVENT_TYPES,
} from '../src/models/firmEvents.js';

describe('retry of a failed event', () => {
  it('waits longer each time and never gives up', () => {
    const waits = [1, 2, 3, 4, 5, 500].map(retryDelay);
    expect(waits).toEqual([5_000, 30_000, 120_000, 600_000, 600_000, 600_000]);
  });
});

describe('NATS connection (P06a)', () => {
  it('connects as its user, with its own reply inbox', () => {
    const options = connectionOptions('nats://nats:4222', { user: 'bff', password: 'fake-pass' });
    expect(options).toMatchObject({ user: 'bff', pass: 'fake-pass', inboxPrefix: '_INBOX.bff' });
  });

  it('connects anonymously without a user', () => {
    const options = connectionOptions('nats://localhost:4222', { user: '', password: '' });
    expect(options).not.toHaveProperty('user');
    expect(options).not.toHaveProperty('inboxPrefix');
  });

  it('reads NATS_USER and NATS_PASSWORD, empty by default', () => {
    expect(loadConfig({}).NATS_USER).toBe('');
    const config = loadConfig({ NATS_USER: 'bff', NATS_PASSWORD: 'fake-pass' });
    expect([config.NATS_USER, config.NATS_PASSWORD]).toEqual(['bff', 'fake-pass']);
  });

  it('subscribes to exactly the subjects it turns into firm events', () => {
    // AF15: the chat subjects (a read marker has no firm stream type of its own) are subscribed to as well.
    expect(FIRM_EVENT_SUBJECTS).toEqual([
      ...new Set([...Object.keys(FIRM_EVENT_TYPES), ...CHAT_EVENT_SUBJECTS]),
    ]);
    expect(FIRM_EVENT_SUBJECTS.every((s) => !s.includes('>') && !s.includes('*'))).toBe(true);
  });
});

/**
 * Probes against the throwaway NATS of `pnpm vm vm-nats-auth-check.sh start` (infra/nats/nats.conf: development
 * passwords `dev-nats-<user>`; anonymous clients are the unrestricted user `dev`). Run with
 * `NATS_AUTH_CHECK_URL=nats://localhost:14222`; skipped otherwise. Runbook 5.5.
 */
const CHECK_URL = process.env.NATS_AUTH_CHECK_URL ?? '';
const BFF = { user: 'bff', password: 'dev-nats-bff' };
const quiet = () => undefined;

// synthetic identifiers, not real people or firms
const SYNTHETIC_ID = '00000000-0000-4000-8000-0000000000aa';

describe.skipIf(!CHECK_URL)('NATS user bff against a real server (P06a)', () => {
  it('reads portal access changes through its own durable consumer and acknowledges them', async () => {
    const dev = await connect({ servers: CHECK_URL });
    const jsm = await jetstreamManager(dev);
    await jsm.streams.add({ name: 'PRACTICE', subjects: ['practice.>'] }).catch(() => undefined);
    await jetstream(dev).publish(
      'practice.portal.access_changed.v1',
      JSON.stringify({ eventId: SYNTHETIC_ID, active: true }),
      { msgID: randomUUID() },
    );
    const bus = await NatsFirmBus.connect(CHECK_URL, quiet, BFF);
    const events = new EventEmitter();
    const applied = once(events, 'applied'); // a latch instead of a sleep
    await bus.consumePortalAccess((event) => Promise.resolve(void events.emit('applied', event)));
    await expect(applied).resolves.toHaveLength(1);
    await bus.close();
    await dev.drain();
  });

  it("receives its firm event subjects and is refused another service's stream", async () => {
    const dev = await connect({ servers: CHECK_URL });
    const nc = await connect(connectionOptions(CHECK_URL, BFF));
    const subject = FIRM_EVENT_SUBJECTS[0] ?? 'practice.client.access_changed.v1';
    const sub = nc.subscribe(subject, { max: 1 });
    await nc.flush();
    dev.publish(subject, '{}');
    for await (const m of sub) expect(m.subject).toBe(subject);
    await expect(
      nc.request('$JS.API.STREAM.INFO.BILLING', '', { timeout: 2000 }),
    ).rejects.toThrow();
    await nc.close();
    await dev.drain();
  });
});
