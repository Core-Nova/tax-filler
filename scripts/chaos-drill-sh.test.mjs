// OP12: offline checks of scripts/chaos-drill.sh and scripts/vm-chaos-drill.sh (no cluster needed): line endings, strict
// mode, no host paths, function size, that prod and staging are refused before any kubectl call (owner decision
// 2026-12-20: drills run in dev only), and that a live drill writes its evidence file beside the result file without the
// drill account's address or password. The refusal is checked with a kubectl stub first on PATH that exits 99; the
// drills run against fakes of kubectl, curl, python3, openssl and sleep (canned answers, no waiting, no cluster).
//   node --test scripts/chaos-drill-sh.test.mjs
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const wrapper = path.join(here, 'chaos-drill.sh');
const runner = path.join(here, 'vm-chaos-drill.sh');
// a kubectl that exits 99: a guard that let a call through would end with 99 (or 4), not with 2
const stubDir = mkdtempSync(path.join(os.tmpdir(), 'chaos-stub-'));
writeFileSync(path.join(stubDir, 'kubectl'), '#!/bin/sh\nexit 99\n');
chmodSync(path.join(stubDir, 'kubectl'), 0o755);
// Windows paths as C:/... (Git Bash reads them); PATH entries are converted with cygpath where it exists
const posix = (p) => p.replaceAll('\\', '/');
const PREFIX_PATH =
  'd="$KUBECTL_STUB"; if command -v cygpath >/dev/null; then d="$(cygpath -u "$d")"; fi; PATH="$d:$PATH" exec bash "$0" "$@"';
const bash = (args, env = {}) =>
  spawnSync('bash', args, {
    encoding: 'utf8',
    env: {
      ...process.env,
      KUBECTL_STUB: posix(stubDir),
      REPO: posix(path.join(here, '..')),
      ...env,
    },
  });
const withStub = (file) => ['-c', PREFIX_PATH, file];
const hasBash = !spawnSync('bash', ['-c', 'true']).error;
const STEM = 'f00dfeedf00dfeedf00dfeedf00dfeed'; // what the fake openssl answers: the password stem
const ACCOUNT = 'chaos-drill-dev@example.test';

// ---- fakes: canned cluster answers; call counters in $FAKE_STATE make the sequence deterministic -----------------
const FAKE_KUBECTL = `#!/usr/bin/env bash
s="$FAKE_STATE"
echo "$*" >>"$s/calls"
bump() { local n=0; if [ -f "$s/$1" ]; then read -r n <"$s/$1" || true; fi; n="\${n:-0}"; n=$((n + 1)); echo "$n" >"$s/$1"; echo "$n"; }
val() { local n=0; if [ -f "$s/$1" ]; then read -r n <"$s/$1" || true; fi; n="\${n:-0}"; echo "$n"; }
case "$*" in
"get ns "*) exit 0 ;;
*"-n monitoring get svc"*) exit 1 ;;
*"get svc ingress-nginx-controller"*) echo 10.0.0.1 ;;
*"get ingress taxfiller"*) echo dev.taxfiller.localhost ;;
*"get deploy bff -o jsonpath={.spec.replicas}"*) echo 1 ;;
*"get deploy bff -o jsonpath={.status.readyReplicas}"*) echo 1 ;;
*"get pods -l app=bff"*) echo bff-abcdef1234-vwxyz ;;
*"delete pod"*) touch "$s/deleted" ;;
*"get pod bff-abcdef1234-vwxyz"*) [ "$(val post.n)" -lt 3 ] || exit 1 ;;
*"get pods -o jsonpath={range"*) printf 'bff 0 \\nidentity-service 0 \\n' ;;
*"get pods --no-headers"*)
  if [ "$(bump ready.n)" = 1 ]; then echo "identity-service-abcdef1234-abcde 0/1 Running 0 1m"; fi
  echo "bff-abcdef1234-vwxyz 1/1 Running 0 1m" ;;
*"get pod nats-0"*) echo False ;;
*"exec postgres-0"*outbox_event*)
  case "$(bump outbox.n)" in 1) echo "0 0" ;; 2) echo "1 0" ;; *) echo "0 1" ;; esac ;;
*"exec postgres-0"*) printf 'filing 10\\nidentity 11\\n' ;;
*"get --raw"*jsz*) echo "IDENTITY 1" ;;
*"get --raw"*mailpit*) echo 0 ;;
*"get --raw"*actuator/health*) echo UP ;;
*"get svc "*) echo 8080 ;;
*" logs deploy/"*) printf 'Connection refused\\nstarted\\nConnection refused\\n' ;;
*"top pods"*) echo "bff-abcdef1234-vwxyz 3m 180Mi" ;;
esac
exit 0
`;
// probes answer 200; after the fault the first answers are a 502 and a timeout (000, exit 28); the sign-up body is kept
const FAKE_CURL = `#!/usr/bin/env bash
s="$FAKE_STATE"
case "$*" in */api/v1/auth/register*)
  cat >>"$s/register.body"
  echo >>"$s/register.body"
  printf 500
  exit 0 ;;
esac
if [ -f "$s/deleted" ]; then
  n=0; if [ -f "$s/post.n" ]; then read -r n <"$s/post.n" || true; fi; n="\${n:-0}"; n=$((n + 1)); echo "$n" >"$s/post.n"
  if [ "$n" = 1 ]; then printf 502; exit 0; fi
  if [ "$n" = 2 ]; then printf 000; exit 28; fi
fi
printf 200
`;
// stands in for vm-chaos-drill.sh under the wrapper: a fault the probe sees, then the result file named by --stamp
const FAKE_RUNNER = `#!/usr/bin/env bash
set -euo pipefail
s="$FAKE_STATE"; kind="$1"; ns="$2"; shift 2; stamp=""
while [ $# -gt 0 ]; do if [ "$1" = --stamp ]; then stamp="$2"; fi; shift; done
touch "$s/deleted"
for _ in $(seq 1 200000); do n=0; if [ -f "$s/post.n" ]; then read -r n <"$s/post.n" || true; fi; n="\${n:-0}"; [ "$n" -lt 3 ] || break; done
mkdir -p "$CHAOS_OUTDIR"
printf 'drill=%s\\nverdict=PASS\\n' "$kind" >"$CHAOS_OUTDIR/$stamp-$kind-$ns.txt"
`;

/** A fresh folder with the fakes on PATH, a state folder, an output folder and a CA file. */
function fakeWorld() {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'chaos-fake-'));
  const bin = path.join(dir, 'bin');
  const state = path.join(dir, 'state');
  mkdirSync(bin);
  mkdirSync(state);
  const files = {
    kubectl: FAKE_KUBECTL,
    curl: FAKE_CURL,
    python3: '#!/bin/sh\ncat\n',
    openssl: `#!/bin/sh\necho ${STEM}\n`,
    sleep: '#!/bin/sh\nexit 0\n',
    'runner.sh': FAKE_RUNNER,
  };
  for (const [name, text] of Object.entries(files)) {
    writeFileSync(path.join(bin, name), text);
    chmodSync(path.join(bin, name), 0o755);
  }
  writeFileSync(path.join(dir, 'ca.crt'), 'test CA\n');
  const out = path.join(dir, 'out');
  const env = {
    KUBECTL_STUB: posix(bin),
    FAKE_STATE: posix(state),
    CHAOS_OUTDIR: posix(out),
    CHAOS_CA: posix(path.join(dir, 'ca.crt')),
    CHAOS_RUNNER: posix(path.join(bin, 'runner.sh')),
    CHAOS_APPS: 'bff identity-service',
  };
  return { dir, state, out, env };
}

const read = (file) => readFileSync(file, 'utf8');

for (const file of [wrapper, runner]) {
  const name = path.basename(file);
  const text = readFileSync(file, 'utf8');

  test(`${name}: LF endings, bash shebang, strict mode, no host paths`, () => {
    assert.ok(!text.includes('\r'), 'no CR');
    assert.ok(text.startsWith('#!/usr/bin/env bash\n'));
    assert.match(text, /^set -euo pipefail$/m);
    assert.ok(!/\/mnt\/c|(^|[^A-Z_])C:[\\/]/.test(text));
  });

  test(`${name}: functions at most 120 lines`, () => {
    let start = -1;
    for (const [i, l] of text.split('\n').entries()) {
      if (/^[a-z_]+\(\) \{/.test(l) && !l.endsWith('}')) start = i;
      if (/^\}/.test(l) && start >= 0) {
        assert.ok(i - start + 1 <= 120, `function at line ${start + 1} too long`);
        start = -1;
      }
    }
  });
}

test('the wrapper refuses prod and staging, also for a dry run', { skip: !hasBash }, () => {
  assert.equal(bash(['-n', wrapper]).status, 0);
  for (const env of ['prod', 'staging', 'taxfiller-prod', 'taxfiller-staging-data']) {
    const r = bash([...withStub(wrapper), env, 'pod', '--dry-run']);
    assert.equal(r.status, 2, `${env}: ${r.stderr}`);
    assert.match(r.stderr, /refused/);
  }
  assert.equal(bash([...withStub(wrapper), 'qa', 'pod']).status, 2);
  assert.equal(bash([...withStub(wrapper), 'dev', 'explode']).status, 2);
  assert.equal(bash([...withStub(wrapper), 'dev']).status, 2);
});

// OP16: kong.yml loads in Kong 3.8 again (scripts/kong-config-parse.test.mjs), so `up` applies the dev overlay's own Kong
// configuration and no longer writes a rewritten copy of it.
test('up keeps the Kong configuration of the dev overlay (no rewritten kong.yml)', () => {
  const text = read(wrapper);
  assert.doesNotMatch(text, /kong\.yml/);
  assert.doesNotMatch(text, /configMapGenerator|kong-declarative-config/);
});

test('the wrapper keeps up and down to dev', { skip: !hasBash }, () => {
  const r = bash([...withStub(wrapper), 'local-vm', 'down']);
  assert.equal(r.status, 2);
  assert.match(r.stderr, /dev only/);
});

test(
  'the runner refuses prod and staging namespaces and the old --yes-prod',
  { skip: !hasBash },
  () => {
    assert.equal(bash(['-n', runner]).status, 0);
    for (const ns of ['taxfiller-prod', 'taxfiller-staging', 'default']) {
      const r = bash([...withStub(runner), 'pod', ns, '--dry-run']);
      assert.equal(r.status, 2, `${ns}: ${r.stderr}`);
      assert.match(r.stderr, /refused/);
    }
    const r = bash([...withStub(runner), 'pod', 'taxfiller-prod', '--yes-prod']);
    assert.equal(r.status, 2);
    assert.match(r.stderr, /refused/);
  },
);

test(
  'a refused environment makes no kubectl call and writes no evidence, even with a working kubectl',
  { skip: !hasBash },
  () => {
    const w = fakeWorld();
    for (const env of ['prod', 'staging']) {
      const r = bash([...withStub(wrapper), env, 'nats'], w.env);
      assert.equal(r.status, 2, r.stderr);
    }
    const r = bash([...withStub(runner), 'nats', 'taxfiller-prod'], w.env);
    assert.equal(r.status, 2, r.stderr);
    assert.equal(existsSync(path.join(w.state, 'calls')), false, 'kubectl was called');
    assert.equal(existsSync(w.out), false, 'an output folder was made');
  },
);

test('the runner rejects a malformed --stamp', { skip: !hasBash }, () => {
  const w = fakeWorld();
  const r = bash([...withStub(runner), 'pod', 'taxfiller-dev', '--stamp', '../x'], w.env);
  assert.equal(r.status, 2);
});

test(
  'the runner writes the evidence beside the result file: probe counts by status code and the failure window',
  { skip: !hasBash, timeout: 120_000 },
  () => {
    const w = fakeWorld();
    const stamp = '20261220T105815Z';
    const r = bash([...withStub(runner), 'pod', 'taxfiller-dev', '--stamp', stamp], w.env);
    assert.equal(r.status, 0, r.stdout + r.stderr);
    const result = read(path.join(w.out, `${stamp}-pod-taxfiller-dev.txt`));
    const evidence = read(path.join(w.out, `${stamp}-pod-taxfiller-dev.evidence.log`));
    assert.match(result, new RegExp(`^evidence=${stamp}-pod-taxfiller-dev\\.evidence\\.log$`, 'm'));
    assert.match(result, /^verdict=PASS$/m);
    assert.match(evidence, /^status 502: 1$/m);
    assert.match(evidence, /^status 000: 1$/m);
    assert.match(evidence, /^status 200: \d+$/m);
    assert.match(evidence, /^failure window: \d+\.\d s to \d+\.\d s after the fault$/m);
    assert.match(evidence, /pod deleted bff-abcdef1234-vwxyz/);
    assert.match(evidence, /monitoring not installed/);
    assert.match(evidence, /verdict: PASS/);
  },
);

test('a dry run of the runner writes no file', { skip: !hasBash }, () => {
  const w = fakeWorld();
  const r = bash([...withStub(runner), 'pod', 'taxfiller-dev', '--dry-run'], w.env);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(existsSync(w.out), false);
});

test(
  'the NATS drill keeps its evidence, reuses one drill account and never writes its address or password',
  { skip: !hasBash, timeout: 240_000 },
  () => {
    const bodies = [];
    for (const stamp of ['20261220T110154Z', '20261220T120154Z']) {
      const w = fakeWorld();
      const r = bash([...withStub(wrapper), 'dev', 'nats'], { ...w.env, CHAOS_STAMP: stamp });
      assert.equal(r.status, 0, r.stdout + r.stderr);
      const base = path.join(w.out, `${stamp}-nats-taxfiller-dev`);
      assert.ok(existsSync(`${base}.txt`), 'the runner wrote its result with the same stamp');
      const evidence = read(`${base}.evidence.log`);
      for (const want of [
        /^status 502: 1$/m,
        /^status 000: 1$/m,
        /^summary: requests=\d+ failed=2 /m,
        /^failure window: epoch /m,
        /^not Ready at some sample: identity-service \(1 samples\)/m,
        /^## container restarts before/m,
        /^changed during the drill: none$/m,
        /^sign-up while NATS was down: HTTP 500$/m,
        /after recovery: unpublished=0 retried=1$/m,
        /^user\.registered written during the outage: yes/m,
        /^IDENTITY 1$/m,
        /^actuator health: identity-service=UP/m,
        /^identity-service "Connection refused": 2$/m,
        /^## memory before/m,
        /^runner exit code: 0$/m,
      ])
        assert.match(evidence, want);
      assert.ok(!evidence.includes('@'), 'no address in the evidence');
      assert.ok(!evidence.includes(ACCOUNT));
      assert.ok(!evidence.includes(STEM), 'no password in the evidence');
      assert.ok(!(r.stdout + r.stderr).includes(STEM), 'no password on screen');
      assert.ok(!(r.stdout + r.stderr).includes(ACCOUNT), 'no address on screen');
      bodies.push(JSON.parse(read(path.join(w.state, 'register.body')).trim()));
    }
    assert.deepEqual(
      bodies.map((b) => b.email),
      [ACCOUNT, ACCOUNT],
      'one fixed account per environment',
    );
    assert.ok(bodies.every((b) => b.password.startsWith(STEM) && b.acceptTerms === true));
  },
);
