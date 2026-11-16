// Parks or unparks an environment: scales every Deployment and StatefulSet of its namespaces to 0 and
// back, remembering the previous replica counts in the annotation taxfiller.io/parked-replicas, so a
// memory-starved VM can run only what is needed. Volumes and data are untouched.
//   pnpm k8s:park <env>      env: dev | staging | prod | local-vm
//   pnpm k8s:unpark <env>
// Argo CD ignores /spec/replicas (see deploy/argocd/apps/applicationset.yaml), so selfHeal does not
// undo a park. Parking apps comes before data; unparking starts data first.
import { spawnSync } from 'node:child_process';

const NAMESPACES = {
  dev: { apps: 'taxfiller-dev', data: 'taxfiller-dev-data' },
  staging: { apps: 'taxfiller-staging', data: 'taxfiller-staging-data' },
  prod: { apps: 'taxfiller-prod', data: 'taxfiller-prod-data' },
  'local-vm': { apps: 'taxfiller', data: 'taxfiller-data' },
};
const [mode, env] = process.argv.slice(2);
const ns = NAMESPACES[env];
if (!['park', 'unpark'].includes(mode) || !ns) {
  console.error(`usage: k8s-park.mjs park|unpark ${Object.keys(NAMESPACES).join('|')}`);
  process.exit(2);
}

// Runs in the VM, script on stdin (no shell quoting needed).
const script = `
set -eu
export KUBECONFIG="$HOME/.kube/config"
ANN=taxfiller.io/parked-replicas
park() { # namespace
  for kind in deployment statefulset; do
    kubectl -n "$1" get "$kind" -o jsonpath='{range .items[*]}{.metadata.name} {.spec.replicas}{"\\n"}{end}' | while read -r name cur; do
      [ -n "$name" ] || continue
      if [ "$cur" != 0 ]; then
        kubectl -n "$1" annotate "$kind/$name" "$ANN=$cur" --overwrite >/dev/null
        kubectl -n "$1" scale "$kind/$name" --replicas=0 >/dev/null
        echo "parked $1/$kind/$name ($cur -> 0)"
      fi
    done
  done
}
unpark() { # namespace
  for kind in statefulset deployment; do
    kubectl -n "$1" get "$kind" -o jsonpath='{range .items[*]}{.metadata.name} {.metadata.annotations.taxfiller\\.io/parked-replicas}{"\\n"}{end}' | while read -r name prev; do
      [ -n "$name" ] && [ -n "$prev" ] || continue
      kubectl -n "$1" scale "$kind/$name" --replicas="$prev" >/dev/null
      kubectl -n "$1" annotate "$kind/$name" "$ANN-" >/dev/null
      echo "unparked $1/$kind/$name (0 -> $prev)"
    done
  done
}
if [ "${mode}" = park ]; then park "${ns.apps}"; park "${ns.data}"; else unpark "${ns.data}"; unpark "${ns.apps}"; fi
`;

const r = spawnSync('wsl', ['-d', 'Ubuntu-24.04', '--', 'bash', '-s'], {
  input: script.replace(/\r/g, ''),
  stdio: ['pipe', 'inherit', 'inherit'],
});
process.exit(r.status ?? 1);
