import { describe, expect, it } from 'vitest';
import { connectionOptions } from '../src/clients/natsBus.js';
import { loadConfig } from '../src/config.js';
import {
  CHAT_EVENT_SUBJECTS,
  FIRM_EVENT_SUBJECTS,
  FIRM_EVENT_TYPES,
} from '../src/models/firmEvents.js';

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
