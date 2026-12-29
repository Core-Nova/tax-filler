// S13: offline checks of the Sealed Secrets tooling (no cluster, no controller). scripts/vm-k8s-seal-secrets.sh runs against
// made-up env files and a fake kubeseal (it records its arguments and answers a SealedSecret whose "encrypted" values are
// hashes), so the mapping env file -> Secret name, namespace and keys, the argument handling and the refusals are checked
// without kubeseal. One test seals with the real kubeseal against a throwaway self-made certificate; it is skipped with the
// reason when kubeseal is not installed on this machine. Also: the read-only compare script against a fake kubectl, the
// installer's refusals, and the generator's opt-in (`sealedSecrets`, default off).
//   node --test scripts/sealed-secrets.test.mjs
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { parseAllDocuments } from 'yaml';
import { ENVS, SEALED_FILE, files, sealedSecretsParts } from './k8s-gen-overlays.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const posix = (p) => p.replaceAll('\\', '/');
const SEAL = posix(path.join(here, 'vm-k8s-seal-secrets.sh'));
const COMPARE = posix(path.join(here, 'vm-k8s-secrets-compare.sh'));
const INSTALL = posix(path.join(here, 'vm-k8s-sealed-secrets.sh'));
const hasBash = !spawnSync('bash', ['-c', 'true']).error;
const hasKubeseal = hasBash && spawnSync('bash', ['-c', 'command -v kubeseal']).status === 0;
const hasOpenssl = hasBash && spawnSync('bash', ['-c', 'command -v openssl']).status === 0;
const skipBash = hasBash ? false : 'bash is not available';

// Made-up values only: none is a real secret, none is personal data.
const FIXTURES = {
  'secrets.env':
    '# comment line\n\nPOSTGRES_SUPERUSER=postgres\nPOSTGRES_SUPERPASS=made-up-superpass-0001\r\n  SERVICE_DB_PASSWORD=made-up-service-0002\nREDIS_PASSWORD=made-up-redis-0003\nS3_ACCESS_KEY=made-up-access-0004\nS3_SECRET_KEY=made-up-s3key-0005==\n',
  'app-secrets.env':
    'BFF_CLIENT_SECRET=made-up-bff-0006\nFILING_FIELD_KEYS=k1:bWFkZS11cC1rZXktbWF0ZXJpYWwtMDAwNw==\nFILING_FIELD_KEY_ACTIVE=k1\n',
  'nats-secrets.env':
    'NATS_PASSWORD_BFF=nats-made-up-0008\nNATS_PASSWORD_TAX_ENGINE=nats-made-up-0009\n',
};
const VALUES = [
  'made-up-superpass-0001',
  'made-up-service-0002',
  'made-up-redis-0003',
  'made-up-s3key-0005==',
  'bWFkZS11cC1rZXktbWF0ZXJpYWwtMDAwNw==',
  'nats-made-up-0008',
];

// The fake kubeseal: logs its arguments, reads the Secret, answers per FAKE_MODE (sealed, plain, leak).
const FAKE_KUBESEAL = `#!/usr/bin/env bash
set -euo pipefail
echo "$*" >>"$FAKE_LOG"
in="$(cat)"
if [ "\${FAKE_MODE:-sealed}" = plain ]; then printf '%s\\n' "$in"; exit 0; fi
name="$(printf '%s\\n' "$in" | sed -n 's/^  name: //p')"
ns="$(printf '%s\\n' "$in" | sed -n 's/^  namespace: //p')"
managed="$(printf '%s\\n' "$in" | grep -c 'sealedsecrets.bitnami.com/managed: "true"' || true)"
printf 'apiVersion: bitnami.com/v1alpha1\\nkind: SealedSecret\\nmetadata:\\n  name: %s\\n  namespace: %s\\nspec:\\n  encryptedData:\\n' "$name" "$ns"
printf '%s\\n' "$in" | sed -n '/^data:/,$p' | tail -n +2 | while IFS= read -r l; do
  k="\${l%%:*}"; k="\${k# }"; k="\${k# }"; v="\${l#*: }"
  if [ "\${FAKE_MODE:-sealed}" = leak ]; then e="$v"; else e="Ag$(printf '%s' "$v" | sha256sum | cut -c1-40)"; fi
  printf '    %s: %s\\n' "$k" "$e"
done
printf '  template:\\n    metadata:\\n      name: %s\\n      namespace: %s\\n      annotations: { fake/managed-count: "%s" }\\n' "$name" "$ns" "$managed"
`;

// The fake kubectl of the compare script: answers `-n NS get secret NAME -o go-template=...` from $FAKE_LIVE/NS__NAME.
const FAKE_KUBECTL = `#!/usr/bin/env bash
f="$FAKE_LIVE/$2__$5"
[ -f "$f" ] || exit 1
cat "$f"
`;

function workspace() {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'sealed-test-'));
  const src = path.join(dir, 'src');
  const bin = path.join(dir, 'bin');
  mkdirSync(src);
  mkdirSync(bin);
  for (const [f, text] of Object.entries(FIXTURES)) writeFileSync(path.join(src, f), text);
  writeFileSync(
    path.join(src, 'secrets.env.example'),
    'POSTGRES_SUPERUSER=postgres\nEXTRA_KEY=CHANGE_ME\n',
  );
  writeFileSync(path.join(bin, 'kubeseal'), FAKE_KUBESEAL, { mode: 0o755 });
  writeFileSync(path.join(bin, 'kubectl'), FAKE_KUBECTL, { mode: 0o755 });
  writeFileSync(
    path.join(dir, 'cert.pem'),
    '-----BEGIN CERTIFICATE-----\nnot-a-real-cert\n-----END CERTIFICATE-----\n',
  );
  writeFileSync(path.join(dir, 'log'), '');
  return { dir, src, bin, out: path.join(dir, 'out'), cert: posix(path.join(dir, 'cert.pem')) };
}

/** Runs a script with bash; PATH gets the workspace's bin first (cygpath on Windows). */
function run(script, args, ws, env = {}) {
  const prefix =
    'd="$FAKE_BIN"; if command -v cygpath >/dev/null; then d="$(cygpath -u "$d")"; fi; PATH="$d:$PATH" exec bash "$0" "$@"';
  return spawnSync('bash', ['-c', prefix, script, ...args], {
    encoding: 'utf8',
    env: {
      ...process.env,
      REPO: posix(path.join(here, '..')),
      FAKE_BIN: posix(ws.bin),
      FAKE_LOG: posix(path.join(ws.dir, 'log')),
      SEALED_SECRETS_SRC: posix(ws.src),
      ...env,
    },
  });
}

const seal = (ws, args, env) => run(SEAL, args, ws, env);
const docsOf = (file) =>
  parseAllDocuments(readFileSync(file, 'utf8'))
    .map((d) => d.toJS())
    .filter(Boolean);
const summary = (docs) =>
  docs.map(
    (d) =>
      `${d.metadata.namespace}/${d.metadata.name}:${Object.keys(d.spec.encryptedData).sort().join(',')}`,
  );

function assertNoValues(text) {
  for (const v of VALUES) {
    assert.ok(!text.includes(v), 'a fixture value was printed or written');
    assert.ok(
      !text.includes(Buffer.from(v).toString('base64')),
      'a fixture value was printed or written in base64',
    );
  }
}

const SECRETS_KEYS =
  'POSTGRES_SUPERPASS,POSTGRES_SUPERUSER,REDIS_PASSWORD,S3_ACCESS_KEY,S3_SECRET_KEY,SERVICE_DB_PASSWORD';
const APP_KEYS = 'BFF_CLIENT_SECRET,FILING_FIELD_KEYS,FILING_FIELD_KEY_ACTIVE';
const NATS_KEYS = 'NATS_PASSWORD_BFF,NATS_PASSWORD_TAX_ENGINE';

test('usage errors exit 2 before kubeseal runs', { skip: skipBash }, () => {
  const ws = workspace();
  for (const args of [
    [],
    ['qa'],
    ['prod', '--cert'],
    ['prod', '--out'],
    ['prod', '--bogus', 'x'],
    ['prod', '--cert', posix(path.join(ws.src, 'secrets.env'))],
  ]) {
    const r = seal(ws, args);
    assert.equal(r.status, 2, `args ${JSON.stringify(args)}: ${r.stderr}`);
  }
  assert.equal(readFileSync(path.join(ws.dir, 'log'), 'utf8'), '', 'kubeseal was called');
});

test(
  'prod: one SealedSecret per Secret of vm-k8s-env-secrets.sh, same names, namespaces and keys',
  { skip: skipBash },
  () => {
    const ws = workspace();
    const r = seal(ws, ['prod', '--cert', ws.cert, '--out', posix(ws.out)]);
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(summary(docsOf(path.join(ws.out, 'data', SEALED_FILE))), [
      `taxfiller-prod-data/data-credentials:${SECRETS_KEYS}`,
      `taxfiller-prod-data/nats-credentials:${NATS_KEYS}`,
    ]);
    assert.deepEqual(summary(docsOf(path.join(ws.out, 'apps', SEALED_FILE))), [
      `taxfiller-prod/data-credentials:${SECRETS_KEYS}`,
      `taxfiller-prod/app-credentials:${APP_KEYS}`,
      `taxfiller-prod/nats-credentials:${NATS_KEYS}`,
    ]);
    const written =
      readFileSync(path.join(ws.out, 'data', SEALED_FILE), 'utf8') +
      readFileSync(path.join(ws.out, 'apps', SEALED_FILE), 'utf8');
    assert.match(
      written,
      /fake\/managed-count: "1"/,
      'the Secret handed to kubeseal carries the managed annotation',
    );
    assertNoValues(r.stdout + r.stderr + written);
    assert.match(
      r.stderr,
      /secrets\.env has no key EXTRA_KEY/,
      'a key of the .example missing in the file is named',
    );
    const log = readFileSync(path.join(ws.dir, 'log'), 'utf8').trim().split('\n');
    assert.equal(log.length, 5);
    for (const line of log) assert.match(line, /--format yaml --scope strict --cert .*cert\.pem/);
    assert.deepEqual(
      readdirSync(path.join(ws.out, 'data')),
      [SEALED_FILE],
      'no temporary file is left',
    );
  },
);

test(
  'local-vm: all five in one file, namespaces taxfiller and taxfiller-data',
  { skip: skipBash },
  () => {
    const ws = workspace();
    const r = seal(ws, ['local-vm', '--cert', ws.cert, '--out', posix(ws.out)]);
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(
      summary(docsOf(path.join(ws.out, SEALED_FILE))).map((s) => s.split(':')[0]),
      [
        'taxfiller-data/data-credentials',
        'taxfiller-data/nats-credentials',
        'taxfiller/data-credentials',
        'taxfiller/app-credentials',
        'taxfiller/nats-credentials',
      ],
    );
  },
);

test('without --cert kubeseal asks the controller in sealed-secrets', { skip: skipBash }, () => {
  const ws = workspace();
  const r = seal(ws, ['dev', '--out', posix(ws.out)]);
  assert.equal(r.status, 0, r.stderr);
  assert.match(
    readFileSync(path.join(ws.dir, 'log'), 'utf8'),
    /--controller-namespace sealed-secrets --controller-name sealed-secrets-controller/,
  );
});

test(
  'a plain Secret or a leaked value from kubeseal is refused and nothing is written',
  { skip: skipBash },
  () => {
    for (const mode of ['plain', 'leak']) {
      const ws = workspace();
      const r = seal(ws, ['staging', '--cert', ws.cert, '--out', posix(ws.out)], {
        FAKE_MODE: mode,
      });
      assert.equal(r.status, 1, `${mode}: ${r.stderr}`);
      assert.match(r.stderr, /refused/);
      assert.ok(!existsSync(path.join(ws.out, 'apps', SEALED_FILE)), `${mode}: a file was written`);
      assert.ok(!existsSync(path.join(ws.out, 'data')), `${mode}: went on after a refusal`);
      assert.deepEqual(
        readdirSync(path.join(ws.out, 'apps')),
        [],
        `${mode}: a temporary file is left`,
      );
      assertNoValues(r.stdout + r.stderr);
    }
  },
);

test(
  'missing env file, a line without "=" and a key given twice are refused without printing values',
  { skip: skipBash },
  () => {
    const cases = [
      ['nats-secrets.env', null, /missing .*nats-secrets\.env/],
      [
        'app-secrets.env',
        'BFF_CLIENT_SECRET=made-up-bff-0006\nmade-up-orphan-value\n',
        /app-secrets\.env:2: no '='/,
      ],
      [
        'app-secrets.env',
        'BFF_CLIENT_SECRET=made-up-bff-0006\nBFF_CLIENT_SECRET=made-up-bff-0007\n',
        /key 'BFF_CLIENT_SECRET' .* twice/,
      ],
    ];
    for (const [file, text, message] of cases) {
      const ws = workspace();
      const target = path.join(ws.src, file);
      if (text === null) rmSync(target);
      else writeFileSync(target, text);
      const r = seal(ws, ['prod', '--cert', ws.cert, '--out', posix(ws.out)]);
      assert.equal(r.status, 1, r.stderr);
      assert.match(r.stderr, message);
      assert.ok(
        !r.stderr.includes('made-up-orphan-value') && !r.stderr.includes('made-up-bff-000'),
      );
    }
  },
);

const b64 = (s) => Buffer.from(s).toString('base64');
/** [key, value] pairs of a fixture env file (comments and blank lines dropped). */
const fixtureEntries = (text) =>
  text
    .replaceAll('\r', '')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('#'))
    .map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]);
/** Writes what the fake kubectl answers for Secret `name` in `ns`: the fixture's keys, base64 values, some changed. */
const writeLive = (live, [ns, name, file], change = {}) =>
  writeFileSync(
    path.join(live, `${ns}__${name}`),
    fixtureEntries(FIXTURES[file])
      .map(([k, v]) => `${k}\t${b64(change[k] ?? v)}\n`)
      .join(''),
  );

test('compare: names differing keys only, exit 1; all equal, exit 0', { skip: skipBash }, () => {
  const ws = workspace();
  const live = path.join(ws.dir, 'live');
  mkdirSync(live);
  for (const ns of ['taxfiller-dev', 'taxfiller-dev-data']) {
    writeLive(live, [ns, 'data-credentials', 'secrets.env']);
    writeLive(live, [ns, 'nats-credentials', 'nats-secrets.env']);
  }
  writeLive(live, ['taxfiller-dev', 'app-credentials', 'app-secrets.env']);
  const ok = run(COMPARE, ['dev'], ws, { FAKE_LIVE: posix(live) });
  assert.equal(ok.status, 0, ok.stdout + ok.stderr);
  assert.match(ok.stdout, /every Secret matches/);
  writeLive(live, ['taxfiller-dev-data', 'data-credentials', 'secrets.env'], {
    SERVICE_DB_PASSWORD: 'made-up-other-0010',
  });
  const bad = run(COMPARE, ['dev'], ws, { FAKE_LIVE: posix(live) });
  assert.equal(bad.status, 1);
  assert.match(
    bad.stdout,
    /taxfiller-dev-data\/data-credentials: 5 same; differs: SERVICE_DB_PASSWORD/,
  );
  assertNoValues(bad.stdout + bad.stderr);
  assert.ok(!(bad.stdout + bad.stderr).includes('made-up-other-0010'));
  assert.equal(run(COMPARE, ['qa'], ws).status, 2);
});

test(
  'installer: unknown mode, a backup inside the repository and unpinned downloads are refused',
  { skip: skipBash },
  () => {
    const ws = workspace();
    // a kubectl that fails: nothing below may reach the cluster
    writeFileSync(path.join(ws.bin, 'kubectl'), '#!/bin/sh\nexit 99\n', { mode: 0o755 });
    assert.equal(run(INSTALL, ['--bogus'], ws).status, 2);
    const inside = run(INSTALL, ['--backup', posix(path.join(here, 'sealed-key-backup.yaml'))], ws);
    assert.equal(inside.status, 1);
    assert.match(inside.stderr, /inside the repository/);
    const unpinned = run(INSTALL, ['--kubeseal'], ws, { KUBESEAL_SHA256: '' });
    assert.equal(unpinned.status, 1);
    assert.match(unpinned.stderr, /KUBESEAL_SHA256 is not pinned/);
    const chart = run(INSTALL, [], ws, { CHART_SHA256: '' });
    assert.equal(chart.status, 1);
    assert.match(chart.stderr, /CHART_SHA256 is not pinned/);
  },
);

test('generator: off by default, opt-in lists the sealed files with wave -1', () => {
  for (const env of Object.values(ENVS))
    assert.deepEqual(sealedSecretsParts(env), { resource: '', patch: '' });
  const plain = files('prod', ENVS.prod);
  assert.ok(!plain['apps/kustomization.yaml'].includes(SEALED_FILE));
  assert.ok(!plain['data/kustomization.yaml'].includes(SEALED_FILE));
  const on = files('prod', { ...ENVS.prod, sealedSecrets: true });
  for (const k of ['apps/kustomization.yaml', 'data/kustomization.yaml']) {
    assert.match(on[k], new RegExp(`^  - ${SEALED_FILE}$`, 'm'));
    assert.match(on[k], /target: \{ kind: SealedSecret \}/);
    assert.match(
      on[k],
      /"apiVersion":"bitnami\.com\/v1alpha1".*"argocd\.argoproj\.io\/sync-wave":"-1"/,
    );
  }
});

test(
  'real kubeseal: seals offline against a throwaway certificate',
  {
    skip: !hasKubeseal
      ? 'kubeseal is not installed on this machine (install the pinned one in the VM: pnpm vm vm-k8s-sealed-secrets.sh --kubeseal)'
      : !hasOpenssl && 'openssl is not available to make the throwaway certificate',
  },
  () => {
    const ws = workspace();
    const key = posix(path.join(ws.dir, 'throwaway.key'));
    const cert = posix(path.join(ws.dir, 'throwaway.pem'));
    const made = spawnSync('bash', [
      '-c',
      `openssl req -x509 -newkey rsa:2048 -nodes -days 1 -subj /CN=sealed-secrets-test -keyout '${key}' -out '${cert}' 2>/dev/null`,
    ]);
    assert.equal(made.status, 0, 'could not make the throwaway certificate');
    // the real kubeseal, not the fake: drop the fake from the workspace's bin
    writeFileSync(path.join(ws.bin, 'kubeseal'), '#!/bin/sh\nexit 99\n', { mode: 0o755 });
    const r = seal(ws, ['prod', '--cert', cert, '--out', posix(ws.out)], {
      KUBESEAL: 'kubeseal',
      FAKE_BIN: posix(ws.dir),
    });
    assert.equal(r.status, 0, r.stderr);
    const docs = docsOf(path.join(ws.out, 'apps', SEALED_FILE));
    assert.deepEqual(summary(docs), [
      `taxfiller-prod/data-credentials:${SECRETS_KEYS}`,
      `taxfiller-prod/app-credentials:${APP_KEYS}`,
      `taxfiller-prod/nats-credentials:${NATS_KEYS}`,
    ]);
    assert.equal(
      docs[0].spec.template.metadata.annotations[
        'sealedsecrets.bitnami.com/skip-set-owner-references'
      ],
      'true',
    );
    assertNoValues(
      readFileSync(path.join(ws.out, 'apps', SEALED_FILE), 'utf8') + r.stdout + r.stderr,
    );
  },
);
