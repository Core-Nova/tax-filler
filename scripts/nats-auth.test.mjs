// P06a: the NATS users made from contracts/asyncapi/events.yaml give each service what the contract says and nothing
// else, the committed server configs are the generated ones, and every Deployment that talks to NATS logs in as its user.
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  DEV_CONF,
  K8S_CONF,
  contractUse,
  covers,
  kebab,
  loadCatalogue,
  natsConf,
  natsUsers,
  passwordVar,
  readOperation,
} from './lib/nats-auth.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const doc = loadCatalogue(root);
const users = natsUsers(doc);
const JS = /^\$JS\./;

/** Per user, straight from the operations: the subjects it sends and the core subjects it reads. */
function expected() {
  const groups = doc['x-nats'].groups;
  const out = {};
  for (const [opId, op] of Object.entries(doc.operations)) {
    const read = readOperation(opId, op, doc);
    const prefix = opId.split('_')[0];
    for (const user of groups[prefix] ?? [kebab(prefix)]) {
      out[user] ??= { sends: new Set(), core: new Set(), consumers: new Set() };
      if (read.kind === 'send') read.subjects.forEach((s) => out[user].sends.add(s));
      if (read.kind === 'core') read.subjects.forEach((s) => out[user].core.add(s));
      (read.durables ?? []).forEach((d) => out[user].consumers.add(`${read.stream}.${d}`));
    }
  }
  return out;
}

describe('NATS users from the event contract (P06a)', () => {
  const want = expected();

  it('has one user per service of the repository', () => {
    for (const user of Object.keys(users)) {
      const dir = ['services', 'apps'].some((d) => existsSync(path.join(root, d, user)));
      assert.ok(dir, `${user}: no services/${user} or apps/${user}`);
    }
    assert.ok(users['bff'] && users['document-service'] && users['tax-engine']);
  });

  it('lets each user publish exactly the subjects it sends', () => {
    for (const [user, perms] of Object.entries(users)) {
      const plain = perms.publish.filter((s) => !JS.test(s));
      assert.deepEqual(plain, [...want[user].sends].sort(), user);
    }
  });

  it('lets each user subscribe only to its own inbox and its core subjects', () => {
    for (const [user, perms] of Object.entries(users)) {
      assert.deepEqual(perms.subscribe, [`_INBOX.${user}.>`, ...want[user].core].sort(), user);
    }
  });

  it('gives JetStream API subjects only for the user’s own streams and consumers', () => {
    const replay = new Set(doc['x-nats'].replayConsumers);
    for (const [user, perms] of Object.entries(users)) {
      const use = contractUse(doc).get(user);
      for (const s of perms.publish.filter((p) => JS.test(p))) {
        assert.ok(
          !/(^|\.)>$/.test(s) || /^\$JS\.(ACK|FC)\.|\.CREATE\.[A-Z]+\.[^.*]+\.>$/.test(s),
          `${user}: ${s}`,
        );
        const m =
          /^\$JS\.(?:API\.(?:STREAM\.(?:INFO|CREATE)|CONSUMER\.(?:CREATE|DURABLE\.CREATE|INFO|MSG\.NEXT|DELETE))|ACK|FC)\.([A-Z]+)(?:\.([^.]+))?/.exec(
            s,
          );
        if (s === '$JS.API.INFO') continue;
        assert.ok(m, `${user}: unexpected ${s}`);
        assert.ok(use.streams.has(m[1]), `${user}: ${s} is on a stream it does not use`);
        const name = m[2];
        if (!name || name === '>' || /\.(STREAM)\./.test(s)) continue;
        const own =
          want[user].consumers.has(`${m[1]}.${name}`) ||
          (replay.has(user) &&
            want[user].consumers.has(`${m[1]}.${name.replace(/-rebuild$/, '')}`));
        const ordered = name === '*' && /^\$JS\.API\.CONSUMER\.CREATE\.[A-Z]+\.\*\./.test(s);
        assert.ok(own || ordered, `${user}: ${s} names a consumer that is not its own`);
      }
    }
  });

  it('never pulls from or acknowledges for a consumer it does not name', () => {
    for (const [user, perms] of Object.entries(users)) {
      for (const s of perms.publish) {
        assert.ok(
          !/MSG\.NEXT\.[A-Z]+\.\*/.test(s) && !/^\$JS\.ACK\.[A-Z]+\.\*/.test(s),
          `${user}: ${s}`,
        );
        assert.ok(!['>', '$JS.>', '$JS.API.>', '_INBOX.>'].includes(s), `${user}: ${s}`);
      }
    }
  });

  it('reads with the BFF exactly the firm and chat event subjects it turns into events', () => {
    const ts = readFileSync(path.join(root, 'apps/bff/src/models/firmEvents.ts'), 'utf8');
    const body = ts.slice(ts.indexOf('FIRM_EVENT_TYPES'), ts.indexOf('FIRM_EVENT_SUBJECTS ='));
    // FIRM_EVENT_TYPES plus the chat subjects (AF15, CHAT_EVENT_SUBJECTS) between them and FIRM_EVENT_SUBJECTS
    const typed = [...body.matchAll(/^\s+'([a-z0-9_.]+)': \{ type:/gm)].map((m) => m[1]);
    const chat = [...body.matchAll(/^\s+'([a-z0-9_.]+)',$/gm)].map((m) => m[1]);
    const subjects = [...new Set([...typed, ...chat])].sort();
    assert.ok(subjects.length > 10);
    assert.deepEqual([...want['bff'].core].sort(), subjects);
  });

  it('matches subject patterns as NATS does', () => {
    assert.ok(covers('identity.member.>', 'identity.member.joined.v1'));
    assert.ok(!covers('identity.member.>', 'identity.member'));
    assert.ok(covers('document.>', 'document.scan.requested.BG'));
    assert.ok(covers('a.*.c', 'a.b.c') && !covers('a.*.c', 'a.b.d'));
    assert.ok(!covers('user.>', 'identity.grant.revoked.v1'));
  });

  it('has the generated server configs committed (pnpm k8s:gen)', () => {
    assert.equal(readFileSync(path.join(root, K8S_CONF), 'utf8'), natsConf(users, 'k8s'));
    assert.equal(readFileSync(path.join(root, DEV_CONF), 'utf8'), natsConf(users, 'dev'));
    assert.ok(!natsConf(users, 'k8s').includes('no_auth_user'));
    assert.ok(natsConf(users, 'k8s').includes(`password: $${passwordVar('bff')}`));
  });

  it('logs every Deployment that talks to NATS in as its own user', () => {
    const base = path.join(root, 'deploy/k8s/base/apps');
    const manifests = readdirSync(base, { recursive: true })
      .map(String)
      .filter((f) => f.endsWith('.yaml'));
    let checked = 0;
    for (const rel of manifests) {
      const text = readFileSync(path.join(base, rel), 'utf8');
      if (!/NATS_URL|NATSURL/.test(text) || !text.includes('kind: Deployment')) continue;
      const user = /- name: NATS_USER\n\s+value: (\S+)/.exec(text)?.[1];
      assert.ok(user && users[user], `${rel}: NATS_USER missing or not a contract user`);
      assert.ok(
        text.includes(`key: ${passwordVar(user)} }`),
        `${rel}: NATS_PASSWORD is not ${passwordVar(user)}`,
      );
      checked++;
    }
    assert.ok(checked >= 14, `only ${checked} Deployments checked`);
  });
});
