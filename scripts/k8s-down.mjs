// Stops the application in the cluster. Data is kept unless you ask for it to go.
//   pnpm k8s:down                       deletes the app workloads only (namespace taxfiller keeps
//                                       its secrets and certificate; data namespace untouched)
//   pnpm k8s:down -- --data             also deletes the data namespace WITH ALL ITS VOLUMES
//                                       (databases, stored files); asks for no confirmation
//   pnpm k8s:down -- --uninstall        removes k3s and the registry (vm-k8s-uninstall.sh)
// pnpm k8s:up brings everything back; after --data the databases start empty.
import { spawnSync } from 'node:child_process';

const VM = 'Ubuntu-24.04';
const REPO = '/mnt/c/Users/fiher/coding/tax-filler';
const args = process.argv.slice(2);
const uninstall = args.includes('--uninstall');
const withData = args.includes('--data');

const kube = 'export KUBECONFIG="$HOME/.kube/config";';
let cmd;
if (uninstall) {
  cmd = `tr -d '\\r' < ${REPO}/scripts/vm-k8s-uninstall.sh | bash`;
} else {
  // Only the Deployments, Services, ConfigMaps, Ingress, Kong config and policies of the apps.
  // The app kustomizations under base/apps do not contain the namespaces or the data stores.
  const apps = [
    'identity-service',
    'tax-engine',
    'filing-service',
    'submission-service',
    'document-service',
    'notification-service',
    'bff',
    'client',
    'kong',
    'ingress',
    'policies',
  ]
    .map((a) => `kubectl delete -k ${REPO}/deploy/k8s/base/apps/${a} --ignore-not-found`)
    .join(' && ');
  cmd = `${kube} ${apps}`;
  if (withData) {
    console.log('Deleting namespace taxfiller-data and every volume in it (all data).');
    cmd += ' && kubectl delete namespace taxfiller-data --ignore-not-found';
  }
}

const r = spawnSync('wsl', ['-d', VM, '--', 'bash', '-c', cmd], { stdio: 'inherit' });
const status = r.status ?? 1;
console.log(status === 0 ? '\nPASS  k8s:down finished' : '\nFAIL  k8s:down exited with an error');
process.exit(status);
