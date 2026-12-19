// F02: the configuration schema check (scripts/config-schema.mjs). Run by `pnpm config:check`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  coverage,
  deployProblems,
  deploymentSettings,
  placeholders,
  pythonDeploymentSettings,
  pythonProblems,
  pythonReads,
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

const PY_CONFIG = `
def _env(name, default):
    return os.environ.get(name, default)

PORT = _env("PORT", "8085")
MAX = _env("UPLOAD_MAX_BYTES", str(20 * MB))
`;
const PY_OTHER = `
COUNTRY_ENV = "SCAN_COUNTRY"
a = os.environ.get(COUNTRY_ENV) or "BG"
b = os.getenv("TESSDATA_DIR", "")
c = os.environ["TESSERACT_CMD"]
os.environ["WRITTEN_ONLY"] = "x"
d = e.get("LOG_LEVEL", "INFO")
f = _int(e, "TIMEOUT_MS", 2000)
`;
const PY_FILES = { 'docscan/config.py': PY_CONFIG, 'docscan/other.py': PY_OTHER };
const PY_SCHEMA = {
  service: 'p-service',
  keys: {
    PORT: { type: 'int', default: '8085', binding: 'env', reader: 'docscan/config.py' },
    UPLOAD_MAX_BYTES: {
      type: 'int',
      default: '20971520',
      binding: 'env',
      reader: 'docscan/config.py',
    },
    SCAN_COUNTRY: { type: 'string', default: 'BG', binding: 'env', reader: 'docscan/other.py' },
    TESSDATA_DIR: { type: 'string', default: '', binding: 'env', reader: 'docscan/other.py' },
    TESSERACT_CMD: { type: 'string', binding: 'env', reader: 'docscan/other.py' },
    LOG_LEVEL: { type: 'string', default: 'INFO', binding: 'env', reader: 'docscan/other.py' },
    TIMEOUT_MS: { type: 'int', default: '2000', binding: 'env', reader: 'docscan/other.py' },
  },
};

test('a Python service: every literal environment read is found, with its literal default', () => {
  const reads = pythonReads(PY_FILES);
  assert.deepEqual([...reads.keys()].sort(), [
    'LOG_LEVEL',
    'PORT',
    'SCAN_COUNTRY',
    'TESSDATA_DIR',
    'TESSERACT_CMD',
    'TIMEOUT_MS',
    'UPLOAD_MAX_BYTES',
  ]);
  assert.deepEqual(reads.get('PORT').defaults, [{ file: 'docscan/config.py', value: '8085' }]);
  assert.deepEqual(reads.get('TIMEOUT_MS').defaults[0].value, '2000');
  assert.deepEqual(reads.get('UPLOAD_MAX_BYTES').defaults, []); // computed: skipped
  assert.deepEqual(pythonProblems(PY_SCHEMA, PY_FILES), []);
});

test('a Python service: an undeclared read, an unread key, a wrong default and a wrong reader are found', () => {
  const undeclared = { ...PY_FILES, 'docscan/more.py': 'x = os.environ.get("X_TEST")\n' };
  assert.match(
    pythonProblems(PY_SCHEMA, undeclared).join('\n'),
    /docscan\/more\.py reads X_TEST, which the schema does not declare/,
  );
  const unread = {
    keys: {
      ...PY_SCHEMA.keys,
      GONE: { type: 'string', default: '', binding: 'env', reader: 'docscan/config.py' },
    },
  };
  assert.match(
    pythonProblems(unread, PY_FILES).join('\n'),
    /GONE: declared, but no source file of the service reads it/,
  );
  const moved = { keys: { ...PY_SCHEMA.keys, PORT: { ...PY_SCHEMA.keys.PORT, default: '9000' } } };
  assert.match(
    pythonProblems(moved, PY_FILES).join('\n'),
    /PORT: default "8085" in docscan\/config.py, "9000" in the schema/,
  );
  const away = {
    keys: { ...PY_SCHEMA.keys, PORT: { ...PY_SCHEMA.keys.PORT, reader: 'docscan/other.py' } },
  };
  assert.match(
    pythonProblems(away, PY_FILES).join('\n'),
    /PORT: reader docscan\/other\.py does not contain PORT/,
  );
  const missing = {
    keys: { ...PY_SCHEMA.keys, PORT: { ...PY_SCHEMA.keys.PORT, reader: 'docscan/nope.py' } },
  };
  assert.match(
    pythonProblems(missing, PY_FILES).join('\n'),
    /PORT: reader docscan\/nope\.py is not a source file/,
  );
});

test('a Python service: a helper variable of the manifest is not configuration, a value expanding a secret is not plain', () => {
  const manifest = `
kind: Deployment
metadata: { name: p-service }
spec:
  template:
    spec:
      containers:
        - name: p
          env:
            - name: DB_PASSWORD
              valueFrom: { secretKeyRef: { name: data-credentials, key: SERVICE_DB_PASSWORD } }
            - name: DOCUMENT_DB_URL
              value: host=db password=$(DB_PASSWORD)
`;
  const settings = pythonDeploymentSettings([manifest], 'p-service');
  assert.deepEqual(
    settings.map((s) => s.name),
    ['DOCUMENT_DB_URL'],
  );
  assert.equal(settings[0].value, undefined);
});
