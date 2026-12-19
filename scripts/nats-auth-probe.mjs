#!/usr/bin/env node
// P06a: the whole permission probe in one command (runbook 5.5). Validates the generated configs (`nats-server -t`),
// starts a throwaway NATS with infra/nats/nats.conf on port 14222 in the Linux host (never the compose NATS on 4222 or
// the cluster), runs the probes of the three clients against it and removes the container again, also on failure:
//   - Kotlin (jnats, libs/messaging NatsPermissionsProbeTest): filing-service, submission-service, insights-service;
//   - BFF (@nats-io, apps/bff test/natsBus.test.ts): bff's durable portal consumer, its core subjects, a refusal;
//   - document-service (nats-py, tests/test_bus_auth.py): its streams, its erasure and firm access durables, refusals.
// Then prints the refusals the server logged (each one a probe expects). Usage: node scripts/nats-auth-probe.mjs
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = process.env.NATS_CHECK_PORT ?? '14222';
const URL = `nats://localhost:${PORT}`;
const windows = process.platform === 'win32';
const gradle = path.join(root, windows ? 'gradlew.bat' : 'gradlew');

/** Runs a command from `cwd` (relative to the repository) with NATS_AUTH_CHECK_URL set; true when it exits 0. */
function run(label, command, args, cwd = '.') {
  console.log(`\n== ${label}`);
  const result = spawnSync(command, args, {
    cwd: path.join(root, cwd),
    stdio: 'inherit',
    shell: windows,
    env: { ...process.env, NATS_AUTH_CHECK_URL: URL, NATS_CHECK_PORT: PORT },
  });
  return result.status === 0;
}

const vm = (step) =>
  run(`vm-nats-auth-check.sh ${step}`, 'pnpm', ['vm', 'vm-nats-auth-check.sh', step]);

const PROBES = [
  [
    'Kotlin probes (jnats)',
    gradle,
    [':libs:messaging:test', '--tests', '*NatsPermissionsProbeTest', '--rerun'],
    '.',
  ],
  ['BFF probes (@nats-io)', 'pnpm', ['exec', 'vitest', 'run', 'test/natsBus.test.ts'], 'apps/bff'],
  [
    'document-service probes (nats-py)',
    'uv',
    ['run', 'pytest', 'tests/test_bus_auth.py'],
    'services/document-service',
  ],
];

function main() {
  if (!vm('test') || !vm('start')) {
    vm('stop');
    process.exit(1);
  }
  const failed = [];
  try {
    for (const [label, command, args, cwd] of PROBES) {
      if (!run(label, command, args, cwd)) failed.push(label);
    }
    vm('logs');
  } finally {
    vm('stop');
  }
  if (failed.length) {
    console.error(`\nNATS permission probes failed: ${failed.join(', ')}`);
    process.exit(1);
  }
  console.log('\nNATS permission probes passed (Kotlin, BFF, document-service).');
}

main();
