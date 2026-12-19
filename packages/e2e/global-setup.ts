import type { ChildProcess } from 'node:child_process';
import { linuxSpawn, linuxSync } from '../../scripts/lib/linux-host.mjs';
import { IS_CLUSTER, MAILPIT_PORT, MAILPIT_URL } from './tests/env';

// E2E_MAILPIT_NS: the data namespace of another environment (taxfiller-prod-data for prod)
const MAILPIT_NS = process.env.E2E_MAILPIT_NS ?? 'taxfiller-data';
const FORWARD_CMD = `kubectl -n ${MAILPIT_NS} port-forward svc/mailpit ${MAILPIT_PORT}:8025 --address 0.0.0.0`;

async function reachable(url: string): Promise<boolean> {
  try {
    return (await fetch(`${url}/api/v1/info`)).ok;
  } catch {
    return false;
  }
}

/**
 * Cluster mode only: Mailpit is not exposed, so forward it from the Linux host that runs k3s (WSL,
 * OrbStack, Lima or this machine; see scripts/lib/linux-host.mjs). WSL and OrbStack forward ports bound on
 * 0.0.0.0 to this machine's localhost. Returns the teardown.
 */
export default async function globalSetup(): Promise<(() => void) | undefined> {
  if (!IS_CLUSTER) return undefined;
  if (process.env.E2E_ROLLOUT_ANONYMOUS === '1') return undefined; // no sign-up, so no mail to read
  if (await reachable(MAILPIT_URL)) return undefined; // someone already forwards it

  const forward: ChildProcess = linuxSpawn(
    ['bash', '-c', `KUBECONFIG=$HOME/.kube/config exec ${FORWARD_CMD}`],
    { stdio: 'ignore' },
  );
  for (let i = 0; i < 60; i += 1) {
    if (await reachable(MAILPIT_URL)) {
      return () => {
        forward.kill();
        // killing the launcher (wsl.exe, orb, limactl) may leave kubectl running on the Linux host
        linuxSync(['pkill', '-f', `port-forward svc/mailpit ${MAILPIT_PORT}`], { stdio: 'ignore' });
      };
    }
    // test-quality: allow-sleep polls the Mailpit port-forward until it answers; there is no event to wait for
    await new Promise((r) => setTimeout(r, 500));
  }
  forward.kill();
  throw new Error(`Mailpit port-forward did not become reachable at ${MAILPIT_URL}`);
}
