// Shared by the live smoke scripts that target the k3s cluster (smoke-cluster.mjs, smoke-documents.mjs).
import { spawnSync } from 'node:child_process';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { linuxSpawn } from './lib/linux-host.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
export const caFile = path.resolve(here, '../deploy/k8s/local-ca.crt');

/** Re-runs the calling script with the local CA trusted (Node reads NODE_EXTRA_CA_CERTS at start only). */
export function trustLocalCa(scriptUrl) {
  if (process.env.NODE_EXTRA_CA_CERTS) return;
  const re = spawnSync(process.execPath, [fileURLToPath(scriptUrl), ...process.argv.slice(2)], {
    stdio: 'inherit',
    env: { ...process.env, NODE_EXTRA_CA_CERTS: caFile },
  });
  process.exit(re.status ?? 1);
}

/**
 * `kubectl port-forward` started on the Linux host for each target {ns, svc, local, remote} (nothing is exposed
 * publicly); the forwards stop when the script exits. Resolves when every local port answers TCP.
 */
export async function forwardPorts(targets) {
  const cmd = targets
    .map((t) => `kubectl -n ${t.ns} port-forward svc/${t.svc} ${t.local}:${t.remote} &`)
    .join(' ');
  const forward = linuxSpawn(['bash', '-c', `export KUBECONFIG=$HOME/.kube/config; ${cmd} wait`], {
    stdio: 'ignore',
  });
  process.on('exit', () => forward.kill());
  forward.unref(); // the script may end while the forward still runs; the exit handler stops it
  for (const t of targets) {
    for (let i = 0; i < 60; i += 1) {
      if (await tcpOpen(t.local)) break;
      await new Promise((r) => setTimeout(r, 500));
    }
  }
}

function tcpOpen(port) {
  return new Promise((resolve) => {
    const socket = net.connect({ host: '127.0.0.1', port });
    socket.once('connect', () => (socket.destroy(), resolve(true)));
    socket.once('error', () => resolve(false));
  });
}

/** Mailpit of the cluster; returns its base URL. */
export async function forwardMailpit() {
  await forwardPorts([{ ns: 'taxfiller-data', svc: 'mailpit', local: 18025, remote: 8025 }]);
  return 'http://127.0.0.1:18025';
}
