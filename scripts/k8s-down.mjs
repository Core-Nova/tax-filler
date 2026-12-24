// Stops the application in the cluster. Data is kept unless you ask for it to go.
//   pnpm k8s:down                       deletes the app workloads only (namespace taxfiller keeps
//                                       its secrets and certificate; data namespace untouched)
//   pnpm k8s:down -- --data             also deletes the data namespace WITH ALL ITS VOLUMES
//                                       (databases, stored files); asks for no confirmation
//   pnpm k8s:down -- --uninstall        removes k3s and the registry (vm-k8s-uninstall.sh)
// Only local-vm (namespaces taxfiller, taxfiller-data) is touched: dev, staging and prod, and their parked state
// (annotation taxfiller.io/parked-replicas), stay as they are. Deleting local-vm workloads that are parked also
// deletes their annotations, so pnpm k8s:up starts them at full size (it prints the budget first).
// pnpm k8s:up brings everything back; after --data the databases start empty.
import { linuxBash, repoPath } from './lib/linux-host.mjs';
import { vmMibFrom } from './lib/k8s-budget.mjs';
import { describeCluster } from './lib/k8s-budget-render.mjs';

const REPO = repoPath();
const args = process.argv.slice(2);
const uninstall = args.includes('--uninstall');
const withData = args.includes('--data');

if (!uninstall) {
  const state = describeCluster(vmMibFrom(undefined, process.env.TAXFILLER_VM_GB));
  if (state?.states['local-vm'] === 'parked') {
    console.log(
      'note: local-vm is parked; deleting its workloads drops the parked marks, k8s:up starts it at full size.',
    );
  }
}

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
  cmd = apps;
  if (withData) {
    console.log('Deleting namespace taxfiller-data and every volume in it (all data).');
    cmd += ' && kubectl delete namespace taxfiller-data --ignore-not-found';
  }
}

const r = linuxBash(cmd, { stdio: 'inherit' });
const status = r.status ?? 1;
console.log(status === 0 ? '\nPASS  k8s:down finished' : '\nFAIL  k8s:down exited with an error');
process.exit(status);
