import { spawn, spawnSync } from 'node:child_process';
import type { ChildProcess } from 'node:child_process';
import { IS_CLUSTER, MAILPIT_PORT, MAILPIT_URL } from './tests/env';

const WSL = ['-d', 'Ubuntu-24.04', '--'];
const FORWARD_CMD = `kubectl -n taxfiller-data port-forward svc/mailpit ${MAILPIT_PORT}:8025 --address 0.0.0.0`;

async function reachable(url: string): Promise<boolean> {
  try {
    return (await fetch(`${url}/api/v1/info`)).ok;
  } catch {
    return false;
  }
}

/**
 * Cluster mode only: Mailpit is not exposed, so forward it from inside the VM. Windows reaches
 * the forward on localhost because WSL forwards ports bound on 0.0.0.0. Returns the teardown.
 */
export default async function globalSetup(): Promise<(() => void) | undefined> {
  if (!IS_CLUSTER) return undefined;
  if (await reachable(MAILPIT_URL)) return undefined; // someone already forwards it

  const forward: ChildProcess = spawn(
    'wsl',
    [...WSL, 'bash', '-c', `KUBECONFIG=$HOME/.kube/config exec ${FORWARD_CMD}`],
    { stdio: 'ignore' },
  );
  for (let i = 0; i < 60; i += 1) {
    if (await reachable(MAILPIT_URL)) {
      return () => {
        forward.kill();
        // killing wsl.exe may leave kubectl running in the VM
        spawnSync('wsl', [...WSL, 'pkill', '-f', `port-forward svc/mailpit ${MAILPIT_PORT}`], {
          stdio: 'ignore',
        });
      };
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  forward.kill();
  throw new Error(`Mailpit port-forward did not become reachable at ${MAILPIT_URL}`);
}
