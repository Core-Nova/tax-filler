import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { APP_URL, IS_CLUSTER } from '../env';

// Q09: the chaos suite drives faults on the Linux host (the VM with k3s) through scripts/vm-chaos-*.sh, run the same way
// as `pnpm vm <script>`: scripts/lib/linux-host.mjs. Nothing here names a path of the host.
const here = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(here, '../../../..');
const HOST = path.join(ROOT, 'scripts/lib/linux-host.mjs');

export interface VmResult {
  status: number;
  output: string;
}

/** The only environment chaos may be aimed at: the local-vm one. Anything else (prod, dev, a remote host) is refused. */
export function assertLocalVm(): void {
  const host = new URL(APP_URL).hostname;
  if (!IS_CLUSTER || host !== 'taxfiller.localhost') {
    throw new Error(
      `chaos runs only against the local-vm cluster (E2E_TARGET=cluster, https://taxfiller.localhost), not ${APP_URL}`,
    );
  }
}

/** Runs scripts/<script> on the Linux host and returns its exit status and output. `env` reaches the script (WSLENV on Windows). */
export function vm(
  script: string,
  args: string[] = [],
  env: Record<string, string> = {},
): VmResult {
  const WSLENV = [...Object.keys(env), process.env.WSLENV].filter(Boolean).join(':');
  const res = spawnSync('node', [HOST, script, ...args], {
    cwd: ROOT,
    encoding: 'utf8',
    env: { ...process.env, ...env, WSLENV },
    timeout: 600_000,
  });
  return { status: res.status ?? 1, output: `${res.stdout ?? ''}${res.stderr ?? ''}`.trim() };
}

/** Undoes every fault chaos may have left (Deployments at 0, database delay). */
export function restoreAll(): VmResult {
  return vm('vm-chaos-restore.sh');
}

export interface Fault {
  name: string;
  inject: () => VmResult;
  undo: () => VmResult;
}

function undoOrThrow(fault: Fault): void {
  const first = fault.undo();
  if (first.status === 0) return;
  process.stderr.write(
    `chaos: undo of "${fault.name}" failed (${first.status}), restoring everything\n${first.output}\n`,
  );
  const all = restoreAll();
  if (all.status !== 0) {
    throw new Error(
      `FAULT NOT UNDONE: ${fault.name}. Run: pnpm vm vm-chaos-restore.sh\n${all.output}`,
    );
  }
}

/**
 * Injects a fault, runs the body, and undoes the fault in `finally`, whatever the body did. An inject that fails is
 * undone too (it may have half worked) before the error is raised.
 */
export async function withFault<T>(fault: Fault, body: () => Promise<T>): Promise<T> {
  try {
    const injected = fault.inject();
    if (injected.status !== 0)
      throw new Error(`could not inject "${fault.name}": ${injected.output}`);
    process.stdout.write(`chaos: ${fault.name} injected\n`);
    return await body();
  } finally {
    undoOrThrow(fault);
    process.stdout.write(`chaos: ${fault.name} undone\n`);
  }
}

/** A Deployment scaled to 0 for the duration of the body. A Deployment that does not exist (exit 4) is a no-op fault. */
export function serviceDown(deployment: string): Fault {
  return {
    name: `${deployment} down`,
    inject: () => {
      const r = vm('vm-chaos-service.sh', ['down', deployment]);
      return r.status === 4 ? { ...r, status: 0 } : r;
    },
    undo: () => {
      const r = vm('vm-chaos-service.sh', ['up', deployment]);
      return r.status === 4 ? { ...r, status: 0 } : r;
    },
  };
}

/** The database made slow (`slow`, a delay of `delayMs` on every answer) or silent (`stall`). */
export function databaseFault(mode: 'slow' | 'stall', delayMs = 3000): Fault {
  return {
    name: `database ${mode}`,
    inject: () => vm('vm-chaos-db.sh', [mode], { CHAOS_DB_DELAY_MS: String(delayMs) }),
    undo: () => vm('vm-chaos-db.sh', ['restore']),
  };
}

/** Several faults at once, undone in reverse order. */
export function allOf(name: string, faults: Fault[]): Fault {
  return {
    name,
    inject: () => {
      for (const [i, f] of faults.entries()) {
        const r = f.inject();
        if (r.status !== 0) {
          for (const done of faults.slice(0, i).reverse()) done.undo();
          return r;
        }
      }
      return { status: 0, output: '' };
    },
    undo: () => {
      let worst: VmResult = { status: 0, output: '' };
      for (const f of [...faults].reverse()) {
        const r = f.undo();
        if (r.status !== 0) worst = r;
      }
      return worst;
    },
  };
}
