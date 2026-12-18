// P06a: one NATS user per service, its permissions made from the event contract (contracts/asyncapi/events.yaml), so
// a service may publish only the subjects it sends, read only the streams and durable consumers it receives on, and
// use only the JetStream API subjects those need. Read by scripts/k8s-gen-overlays.mjs (writes the server configs
// below) and scripts/nats-auth.test.mjs (pnpm contracts:check).
//
// Per user: publish its send subjects; `$JS.API.INFO`; STREAM.INFO and STREAM.CREATE of every stream it sends or
// receives on (streams are "created by whoever starts first"); per durable consumer CONSUMER.CREATE (both subject
// forms), DURABLE.CREATE, INFO, MSG.NEXT and `$JS.ACK.<stream>.<durable>.>`; per ordered consumer CONSUMER.CREATE of
// that stream (unnamed, or named with exactly its filter) and `$JS.FC.<stream>.>` (flow control); subscribe its core
// subjects and its own inbox `_INBOX.<user>.>` (clients set the inbox prefix, so no user reads another's replies).
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

export const CATALOGUE = 'contracts/asyncapi/events.yaml';
export const K8S_CONF = 'deploy/k8s/base/data/nats/nats.conf';
export const DEV_CONF = 'infra/nats/nats.conf';
export const CONSUMER_KINDS = ['ordered', 'core'];
const DURABLE = /durable `([^`]+)`/;

/** The parsed event catalogue. */
export function loadCatalogue(rootDir = root) {
  return parse(readFileSync(path.join(rootDir, CATALOGUE), 'utf8'));
}

/** `documentService` → `document-service`; kebab-case ids stay as they are. */
export function kebab(name) {
  return name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
}

/** Environment variable holding the user's password (server side and the key in the Secret nats-credentials). */
export function passwordVar(user) {
  return `NATS_PASSWORD_${user.toUpperCase().replaceAll('-', '_')}`;
}

/** True when the NATS subject pattern `pattern` covers the literal or wildcard subject `subject`. */
export function covers(pattern, subject) {
  const p = pattern.split('.');
  const s = subject.split('.');
  for (let i = 0; i < p.length; i++) {
    if (p[i] === '>') return s.length > i;
    if (i >= s.length) return false;
    if (p[i] !== '*' && p[i] !== s[i]) return false;
  }
  return p.length === s.length;
}

/** Every value of `text` with its `{param}` replaced by the parameter's enum values, or `*` when it has none. */
function expand(text, params, wildcard) {
  const names = [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]);
  let out = [text];
  for (const name of names) {
    const values = params?.[name]?.enum ?? (wildcard ? ['*'] : null);
    if (!values) throw new Error(`${text}: parameter ${name} has no enum`);
    out = out.flatMap((t) => values.map((v) => t.replaceAll(`{${name}}`, v)));
  }
  return out;
}

function streamOf(streams, subject) {
  const hits = Object.entries(streams).filter(([, subjects]) =>
    subjects.some((p) => covers(p, subject)),
  );
  if (hits.length !== 1) throw new Error(`${subject}: in ${hits.length} streams, expected 1`);
  return hits[0][0];
}

function usersOf(opId, groups) {
  const prefix = opId.split('_')[0];
  return groups[prefix] ?? [kebab(prefix)];
}

/** What one operation means for its users: kind (send, durable, ordered, core), stream, subjects, durables. */
export function readOperation(opId, op, doc) {
  const channelId = String(op.channel?.$ref ?? '')
    .split('/')
    .pop();
  const channel = doc.channels?.[channelId];
  if (!channel) throw new Error(`${opId}: unknown channel ${channelId}`);
  const streams = doc['x-nats'].streams;
  const subjects = expand(channel.address, channel.parameters, true);
  const stream = streamOf(streams, subjects[0]);
  if (op.action === 'send') return { kind: 'send', stream, subjects };
  const durable = DURABLE.exec(op.title ?? '')?.[1];
  if (durable) {
    return { kind: 'durable', stream, subjects, durables: expand(durable, channel.parameters) };
  }
  if (!CONSUMER_KINDS.includes(op['x-consumer'])) {
    throw new Error(
      `${opId}: a receive operation names a durable or sets x-consumer: ordered|core`,
    );
  }
  return { kind: op['x-consumer'], stream, subjects };
}

function emptyUse() {
  return {
    sends: new Set(),
    streams: new Set(),
    durables: new Map(),
    ordered: new Map(),
    core: new Set(),
  };
}

function record(use, read) {
  // a core subscription reads plain NATS messages and never touches the stream
  if (read.kind !== 'core') use.streams.add(read.stream);
  if (read.kind === 'send') read.subjects.forEach((s) => use.sends.add(s));
  if (read.kind === 'core') read.subjects.forEach((s) => use.core.add(s));
  if (read.kind === 'durable')
    read.durables.forEach((d) => use.durables.set(`${read.stream}.${d}`, read));
  if (read.kind === 'ordered')
    read.subjects.forEach((s) => use.ordered.set(`${read.stream} ${s}`, read));
}

/** Per user (service name): the sends, streams, durables, ordered and core subscriptions the contract gives it. */
export function contractUse(doc) {
  const groups = doc['x-nats']?.groups ?? {};
  const uses = new Map();
  for (const [opId, op] of Object.entries(doc.operations ?? {})) {
    const read = readOperation(opId, op, doc);
    for (const user of usersOf(opId, groups)) {
      if (!uses.has(user)) uses.set(user, emptyUse());
      record(uses.get(user), read);
    }
  }
  return uses;
}

function consumerSubjects(stream, name) {
  return [
    `$JS.API.CONSUMER.CREATE.${stream}.${name}`,
    `$JS.API.CONSUMER.CREATE.${stream}.${name}.>`,
    `$JS.API.CONSUMER.DURABLE.CREATE.${stream}.${name}`,
    `$JS.API.CONSUMER.INFO.${stream}.${name}`,
    `$JS.API.CONSUMER.MSG.NEXT.${stream}.${name}`,
  ];
}

function durablePublish(key, replay) {
  const [stream, durable] = [key.slice(0, key.indexOf('.')), key.slice(key.indexOf('.') + 1)];
  const out = [...consumerSubjects(stream, durable), `$JS.ACK.${stream}.${durable}.>`];
  if (replay) {
    const name = `${durable}-rebuild`;
    out.push(...consumerSubjects(stream, name), `$JS.API.CONSUMER.DELETE.${stream}.${name}`);
  }
  return out;
}

function orderedPublish(read) {
  return read.subjects.flatMap((s) => [
    `$JS.API.CONSUMER.CREATE.${read.stream}`,
    `$JS.API.CONSUMER.CREATE.${read.stream}.*.${s}`,
    `$JS.FC.${read.stream}.>`,
  ]);
}

const sorted = (values) => [...new Set(values)].sort();

/** The NATS permissions of one user, from its contract use. */
export function permissionsOf(user, use, { replay = false } = {}) {
  const publish = [...use.sends, '$JS.API.INFO'];
  for (const stream of use.streams) {
    publish.push(`$JS.API.STREAM.INFO.${stream}`, `$JS.API.STREAM.CREATE.${stream}`);
  }
  for (const key of use.durables.keys()) publish.push(...durablePublish(key, replay));
  for (const read of use.ordered.values()) publish.push(...orderedPublish(read));
  const subscribe = [`_INBOX.${user}.>`, ...use.core];
  return { publish: sorted(publish), subscribe: sorted(subscribe) };
}

/** Every user's permissions, by user name, sorted. */
export function natsUsers(doc) {
  const replayers = new Set(doc['x-nats']?.replayConsumers ?? []);
  const uses = contractUse(doc);
  return Object.fromEntries(
    [...uses.keys()]
      .sort()
      .map((user) => [user, permissionsOf(user, uses.get(user), { replay: replayers.has(user) })]),
  );
}

const list = (values, indent) =>
  `[\n${values.map((v) => `${indent}  "${v}"`).join(',\n')}\n${indent}]`;

function userBlock(user, perms, password) {
  return `    {
      user: "${user}"
      password: ${password}
      permissions: {
        publish: { allow: ${list(perms.publish, '        ')} }
        subscribe: { allow: ${list(perms.subscribe, '        ')} }
      }
    }`;
}

const SERVER = `port: 4222
http_port: 8222
jetstream {
  store_dir: "/data"
}
`;

/**
 * The server config. `k8s`: passwords from the environment (`$NATS_PASSWORD_<USER>`, Secret nats-credentials), no
 * anonymous clients. `dev` (docker compose): the same users with public development passwords `dev-nats-<user>`, plus a
 * user `dev` without limits that anonymous clients become (tests and services started without NATS_USER keep working).
 */
export function natsConf(users, mode) {
  const blocks = Object.entries(users).map(([user, perms]) =>
    userBlock(user, perms, mode === 'k8s' ? `$${passwordVar(user)}` : `"dev-nats-${user}"`),
  );
  if (mode === 'dev') blocks.push(`    { user: "dev", password: "dev-nats-dev" }`);
  const anonymous = mode === 'dev' ? 'no_auth_user: "dev"\n' : '';
  return `# GENERATED by scripts/k8s-gen-overlays.mjs (scripts/lib/nats-auth.mjs) from ${CATALOGUE}. Do not edit:
# change the contract, then run pnpm k8s:gen. One user per service (P06a, deploy/README.md "NATS users").
${SERVER}${anonymous}authorization {
  users: [
${blocks.join(',\n')}
  ]
}
`;
}

/** Keys of the Secret nats-credentials (both namespaces of an environment), for the `.example` env files. */
export function secretsExample(users) {
  const lines = Object.keys(users).map((u) => `${passwordVar(u)}=CHANGE_ME_NATS`);
  return `# Keys of the nats-credentials Secret (P06a): one NATS password per service, read by the NATS server (data namespace)
# and by the service (app namespace). Git-ignored copy: nats-secrets.env; the secrets scripts replace CHANGE_ME_NATS with
# nats-<32 hex digits>: NATS parses the variable's value, so a password must start with a letter (one starting with a
# digit stops the server). Generated by pnpm k8s:gen from ${CATALOGUE}. Never commit real values.
${lines.join('\n')}
`;
}
