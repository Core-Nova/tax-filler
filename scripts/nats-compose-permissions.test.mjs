// P06a: the per-service NATS users hold on the running compose NATS (infra/nats/nats.conf, generated from
// contracts/asyncapi/events.yaml): every service logs in with its development password `dev-nats-<user>`, and the server
// refuses it another service's subject, another service's reply inbox and a stream it does not use.
//
// Runs against the compose NATS when one answers at NATS_COMPOSE_URL (default nats://localhost:<NATS_PORT or 4222>);
// skipped with the reason when none answers, or when the one that answers accepts any login (a container started
// before the users existed: recreate it, `docker compose up -d --force-recreate nats` in the VM). Only read-only
// JetStream calls and publishes the server must refuse are sent: when a refused publish is let through by mistake the
// test fails, and that one empty message is the only trace it leaves. The throwaway-server probes of all three clients
// are `node scripts/nats-auth-probe.mjs` (runbook 5.5); this one speaks the NATS text protocol, with no client library.
import assert from 'node:assert/strict';
import net from 'node:net';
import path from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { covers, loadCatalogue, natsUsers } from './lib/nats-auth.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const users = natsUsers(loadCatalogue(root));
const names = Object.keys(users);
const target = new URL(
  process.env.NATS_COMPOSE_URL ?? `nats://localhost:${process.env.NATS_PORT ?? '4222'}`,
);
const TIMEOUT_MS = 4000;
const tag = process.pid.toString(36);

const passwordOf = (user) => `dev-nats-${user}`;
const isWildcard = (subject) => subject.includes('*') || subject.includes('>');
const sendsOf = (user) =>
  users[user].publish.filter((s) => !s.startsWith('$JS.') && !isWildcard(s));
const errors = (reply) => reply.lines.filter((l) => l.startsWith('-ERR'));

/**
 * One connection: waits for INFO, logs in as `user` (CONNECT), sends `commands` and a PING, and collects the server's
 * lines until `done(lines)` holds (default: the PONG), the server closes or the time is up. Never rejects: a refused
 * connection comes back as `{ refused: <code> }`.
 */
function exchange({ user, password, commands = [], done = (lines) => lines.includes('PONG') }) {
  return new Promise((resolve) => {
    const socket = net.connect(Number(target.port || 4222), target.hostname);
    const state = { socket, buffer: '', lines: [], sent: false, finished: false, resolve, done };
    socket.setTimeout(TIMEOUT_MS, () => finish(state, { timedOut: true }));
    socket.on('error', (error) => finish(state, { refused: error.code ?? String(error) }));
    socket.on('close', () => finish(state, { closed: true }));
    socket.on('data', (chunk) => receive(state, chunk, { user, password, commands }));
  });
}

function receive(state, chunk, login) {
  state.buffer += chunk.toString('utf8');
  const parts = state.buffer.split('\r\n');
  state.buffer = parts.pop();
  state.lines.push(...parts);
  if (!state.sent && state.lines.some((l) => l.startsWith('INFO '))) {
    state.sent = true;
    state.socket.write(connectFrame(login));
    return;
  }
  if (state.sent && state.done(state.lines)) finish(state, {});
}

function connectFrame({ user, password, commands }) {
  const options = {
    verbose: false,
    pedantic: false,
    lang: 'node',
    version: 'probe',
    protocol: 1,
    headers: true,
  };
  if (user) Object.assign(options, { user, pass: password, name: `compose-probe-${user}` });
  return [`CONNECT ${JSON.stringify(options)}`, ...commands, 'PING', ''].join('\r\n');
}

function finish(state, outcome) {
  if (state.finished) return;
  state.finished = true;
  state.socket.destroy();
  state.resolve({ lines: state.lines, ...outcome });
}

/** Why the tests cannot run against this NATS, or '' when they can. */
async function skipReason() {
  const where = `${target.hostname}:${target.port || 4222}`;
  const anonymous = await exchange({});
  if (anonymous.refused || anonymous.timedOut || !anonymous.lines.includes('PONG')) {
    return `no compose NATS answers at ${where} (pnpm infra:up starts it)`;
  }
  const wrong = await exchange({ user: names[0], password: 'not-the-password' });
  if (!errors(wrong).some((l) => /Authorization Violation/i.test(l))) {
    return `the NATS at ${where} accepts any login, so it runs without the P06a users: recreate its container (docker compose up -d --force-recreate nats in the VM)`;
  }
  return '';
}

/** A subject another service publishes that `user` may not publish. */
function foreignSubject(user) {
  const own = users[user].publish;
  for (const other of names) {
    if (other === user) continue;
    const subject = sendsOf(other).find((s) => !own.some((pattern) => covers(pattern, s)));
    if (subject) return { owner: other, subject };
  }
  return null;
}

const reason = await skipReason();
if (reason) console.log(`nats-compose-permissions: skipped, ${reason}`);

describe('NATS users on the compose NATS (P06a)', { skip: reason || false }, () => {
  it('every service logs in with its own user and gets JetStream account info on its own inbox', async () => {
    for (const user of names) {
      const inbox = `_INBOX.${user}.${tag}`;
      const reply = await exchange({
        user,
        password: passwordOf(user),
        commands: [`SUB ${inbox} 1`, `PUB $JS.API.INFO ${inbox} 0`, ''],
        done: (lines) =>
          lines.some((l) => l.startsWith('MSG ')) || lines.some((l) => l.startsWith('-ERR')),
      });
      assert.deepEqual(errors(reply), [], `${user}: ${errors(reply).join(' ')}`);
      assert.ok(
        reply.lines.some((l) => l.startsWith(`MSG ${inbox} 1`)),
        `${user}: no answer from $JS.API.INFO`,
      );
    }
  });

  it('no service may publish a subject another service publishes', async () => {
    for (const user of names) {
      const foreign = foreignSubject(user);
      if (!foreign) continue;
      const reply = await exchange({
        user,
        password: passwordOf(user),
        commands: [`PUB ${foreign.subject} 0`, ''],
      });
      const refused = `Permissions Violation for Publish to "${foreign.subject}"`;
      assert.ok(
        errors(reply).some((l) => l.includes(refused)),
        `${user} published ${foreign.owner}'s subject ${foreign.subject}: ${reply.lines.join(' | ')}`,
      );
    }
  });

  it("no service may read another service's reply inbox", async () => {
    for (const [index, user] of names.entries()) {
      const other = names[(index + 1) % names.length];
      const reply = await exchange({
        user,
        password: passwordOf(user),
        commands: [`SUB _INBOX.${other}.> 1`],
      });
      assert.ok(
        errors(reply).some((l) =>
          l.includes(`Permissions Violation for Subscription to "_INBOX.${other}.>"`),
        ),
        `${user} subscribed to ${other}'s inbox: ${reply.lines.join(' | ')}`,
      );
    }
  });

  it('no service may ask about a stream it does not use', async () => {
    const streams = new Set(
      Object.values(users).flatMap((p) =>
        p.publish.filter((s) => s.startsWith('$JS.API.STREAM.INFO.')),
      ),
    );
    for (const user of names) {
      const subject = [...streams].find(
        (s) => !users[user].publish.some((pattern) => covers(pattern, s)),
      );
      if (!subject) continue;
      const reply = await exchange({
        user,
        password: passwordOf(user),
        commands: [`PUB ${subject} 0`, ''],
      });
      assert.ok(
        errors(reply).some((l) => l.includes(`Permissions Violation for Publish to "${subject}"`)),
        `${user} may call ${subject}: ${reply.lines.join(' | ')}`,
      );
    }
  });
});
