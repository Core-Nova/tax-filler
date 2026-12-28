// Parks or unparks an environment: scales every Deployment and StatefulSet of its namespaces to 0 and
// back, remembering the previous replica counts in the annotation taxfiller.io/parked-replicas, so a
// memory-starved VM can run only what is needed. Volumes and data are untouched.
//   pnpm k8s:park <env>      env: dev | staging | prod | local-vm
//   pnpm k8s:unpark <env>    refuses when the environments that run plus <env> do not fit the VM memory
//                            (static budget, pnpm k8s:budget); --force overrides; --check only prints the verdict.
//                            VM memory: TAXFILLER_VM_GB, default 15, on macOS 20.
// Argo CD ignores /spec/replicas (see deploy/argocd/apps/applicationset.yaml), so selfHeal does not
// undo a park. Parking apps comes before data; unparking starts data first.
import { linuxScript } from './lib/linux-host.mjs';
import {
  parkMessage,
  parseParkArgs,
  runningEnvs,
  unparkDecision,
  vmMibFrom,
} from './lib/k8s-budget.mjs';
import { ENV_NAMESPACES, clusterLines, staticBudget } from './lib/k8s-budget-render.mjs';

const NAMESPACES = {
  dev: { apps: 'taxfiller-dev', data: 'taxfiller-dev-data' },
  staging: { apps: 'taxfiller-staging', data: 'taxfiller-staging-data' },
  prod: { apps: 'taxfiller-prod', data: 'taxfiller-prod-data' },
  'local-vm': { apps: 'taxfiller', data: 'taxfiller-data' },
};
const { mode, env, force, check } = parseParkArgs(process.argv.slice(2));
const ns = NAMESPACES[env];
if (!['park', 'unpark'].includes(mode) || !ns) {
  console.error(
    `usage: k8s-park.mjs park|unpark ${Object.keys(NAMESPACES).join('|')} [--force|--check]`,
  );
  process.exit(2);
}

// Runs on the Linux host, script on stdin (no shell quoting needed).
const script = `
set -eu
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

/** Before an unpark: true when the static budget fits (or --force). */
function checkBudget() {
  const b = staticBudget();
  const lines = clusterLines();
  if (!lines) {
    console.error(
      'budget: the cluster cannot be read, so what runs is unknown (--force skips the check).',
    );
    return force;
  }
  const decision = unparkDecision({
    env,
    running: runningEnvs(lines, ENV_NAMESPACES),
    envs: b.envs,
    base: b.base,
    vmMib: vmMibFrom(undefined, process.env.TAXFILLER_VM_GB),
  });
  (decision.ok ? console.log : console.error)(decision.message);
  return decision.ok || force;
}

if (mode === 'unpark' && !checkBudget()) process.exit(1);
if (check) process.exit(0);
const r = linuxScript(script, { stdio: ['pipe', 'inherit', 'inherit'] });
if (mode === 'park' && r.status === 0) console.log(parkMessage(env, staticBudget().envs));
process.exit(r.status ?? 1);
