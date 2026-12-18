// F02: the configuration schema check (scripts/config-schema.mjs). Run by `pnpm config:check`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  coverage,
  deployProblems,
  deploymentSettings,
  placeholders,
  relaxedEnv,
  scaffold,
  serviceProblems,
  ymlProblems,
} from './config-schema.mjs';

const YML = `
spring:
  datasource:
    url: \${DB_URL:jdbc:postgresql://localhost:5432/x}
    password: \${DB_PASSWORD}
taxfiller:
  x:
    ttl: \${X_TTL:30s}
    flags: \${X_FLAGS:}
`;

const SCHEMA = {
  service: 'x-service',
  keys: {
    DB_URL: {
      property: 'spring.datasource.url',
      type: 'url',
      default: 'jdbc:postgresql://localhost:5432/x',
    },
    DB_PASSWORD: { property: 'spring.datasource.password', type: 'string', secret: true },
    X_TTL: { property: 'taxfiller.x.ttl', type: 'duration', default: '30s' },
    X_FLAGS: { property: 'taxfiller.x.flags', type: 'list', default: '' },
    TAXFILLER_X_NATSURL: { property: 'taxfiller.x.nats-url', type: 'url', binding: 'relaxed' },
  },
};

test('application.yml placeholders are read with their property and default', () => {
  assert.deepEqual(placeholders(YML), [
    {
      env: 'DB_URL',
      property: 'spring.datasource.url',
      default: 'jdbc:postgresql://localhost:5432/x',
    },
    { env: 'DB_PASSWORD', property: 'spring.datasource.password', default: undefined },
    { env: 'X_TTL', property: 'taxfiller.x.ttl', default: '30s' },
    { env: 'X_FLAGS', property: 'taxfiller.x.flags', default: '' },
  ]);
  assert.equal(relaxedEnv('taxfiller.filing.nats-url'), 'TAXFILLER_FILING_NATSURL');
});

test('a schema that matches application.yml has no problems; drift either way is found', () => {
  assert.deepEqual(ymlProblems(SCHEMA, placeholders(YML)), []);
  const unknown = ymlProblems(SCHEMA, placeholders(`${YML}    extra: \${X_EXTRA:1}\n`));
  assert.match(
    unknown.join('\n'),
    /reads X_EXTRA \(taxfiller\.x\.extra\), which the schema does not declare/,
  );
  const moved = ymlProblems(
    SCHEMA,
    placeholders(YML.replace('ttl: ${X_TTL:30s}', 'ttl: ${X_TTL:1m}')),
  );
  assert.match(moved.join('\n'), /X_TTL: default "1m" in application.yml, "30s" in the schema/);
  const unread = {
    keys: { ...SCHEMA.keys, GONE: { property: 'a.b', type: 'string', default: '' } },
  };
  assert.match(
    ymlProblems(unread, placeholders(YML)).join('\n'),
    /GONE: declared, but application.yml does not read it/,
  );
  const badType = {
    keys: {
      ...SCHEMA.keys,
      X_TTL: { property: 'taxfiller.x.ttl', type: 'duration', default: 'soon' },
    },
  };
  assert.match(
    ymlProblems(badType, placeholders(YML.replace('30s', 'soon'))).join('\n'),
    /default soon is not a duration/,
  );
});

const DEPLOYMENT = `apiVersion: v1
kind: ConfigMap
metadata: { name: x-service-config }
data:
  SERVER_PORT: '8080'
  DB_URL: jdbc:postgresql://postgres:5432/x
  TAXFILLER_X_NATSURL: nats://nats:4222
---
apiVersion: apps/v1
kind: Deployment
metadata: { name: x-service }
spec:
  template:
    spec:
      containers:
        - name: x
          env:
            - name: DB_PASSWORD
              valueFrom: { secretKeyRef: { name: data-credentials, key: SERVICE_DB_PASSWORD } }
`;

const TEMPLATES = {
  'data-credentials': {
    prod: new Set(['SERVICE_DB_PASSWORD']),
    dev: new Set(['SERVICE_DB_PASSWORD']),
  },
};

test('the deployment and the overlays may only set declared keys, secrets only from a Secret in every template', () => {
  const base = deploymentSettings(DEPLOYMENT, 'x-service');
  assert.deepEqual(deployProblems(SCHEMA, base, [], TEMPLATES), []);
  const overlays = [
    { overlay: 'prod', name: 'NOT_DECLARED', value: 'x' },
    { overlay: 'prod', name: 'X_TTL', value: 'later' },
  ];
  const found = deployProblems(SCHEMA, base, overlays, TEMPLATES).join('\n');
  assert.match(found, /overlay prod sets NOT_DECLARED, which the schema does not declare/);
  assert.match(found, /overlay prod sets X_TTL to a value that is not a duration/);
  const plain = deploymentSettings(DEPLOYMENT.replace('SERVER_PORT', 'DB_PASSWORD'), 'x-service');
  assert.match(
    deployProblems(SCHEMA, plain, [], TEMPLATES).join('\n'),
    /sets the secret DB_PASSWORD as a plain value/,
  );
  const thin = { 'data-credentials': { ...TEMPLATES['data-credentials'], staging: new Set() } };
  assert.match(
    deployProblems(SCHEMA, base, [], thin).join('\n'),
    /key SERVICE_DB_PASSWORD is missing from deploy\/k8s\/overlays\/staging\/secrets\.env\.example/,
  );
  const unset = base.filter((s) => s.name !== 'DB_PASSWORD');
  assert.match(
    deployProblems(SCHEMA, unset, [], TEMPLATES).join('\n'),
    /DB_PASSWORD has no default and the deployment does not set it/,
  );
});

const secretRef = (optional) => `
kind: Deployment
metadata: { name: x-service }
spec:
  template:
    spec:
      containers:
        - name: x
          env:
            - name: DB_PASSWORD
              valueFrom: { secretKeyRef: { name: by-hand, key: K${optional ? ', optional: true' : ''} } }
`;

function optionalKeyProblems(optional) {
  return deployProblems(
    SCHEMA,
    deploymentSettings(secretRef(optional), 'x-service'),
    [],
    TEMPLATES,
  ).filter((p) => p.includes('no template'));
}

test('an optional key of a Secret the overlays do not generate needs no template, a required one does', () => {
  assert.deepEqual(optionalKeyProblems(true), []);
  assert.equal(optionalKeyProblems(false).length, 1);
});

test('every service with a schema agrees with its application.yml, deployment, overlays and secret templates', () => {
  const { covered } = coverage();
  assert.ok(covered.includes('filing-service') && covered.includes('notification-service'));
  assert.deepEqual(
    covered.flatMap((s) => serviceProblems(s)),
    [],
  );
});

test('a scaffold lists every variable of application.yml and guesses secrets from the name', () => {
  const text = scaffold('filing-service');
  assert.match(
    text,
    /FILING_SERVICE_CLIENT_SECRET: \{ property: taxfiller\.filing\.reminders\.engine-client-secret, .*secret: true \}/,
  );
  assert.match(text, /FILING_ENGINE_TOKEN_URL: \{ property: [^}]*default: "[^"]*" \}/);
});

test('a key a library reads from the environment itself (binding env) needs no application.yml, but names its reader', () => {
  const keys = {
    ...SCHEMA.keys,
    NATS_USER: {
      type: 'string',
      default: '',
      binding: 'env',
      reader: 'libs/messaging NatsCredentials',
    },
    NATS_PASSWORD: { type: 'string', binding: 'env', secret: true },
  };
  const problems = ymlProblems({ ...SCHEMA, keys }, placeholders(YML));
  assert.deepEqual(problems, ['NATS_PASSWORD: binding env names its reader']);
});
