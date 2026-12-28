// Renders the manifests that the static budget (scripts/lib/k8s-budget.mjs) adds up. Rendering is
// `kubectl kustomize`, which works offline on this machine when kubectl is installed; otherwise it runs on
// the Linux host (scripts/lib/linux-host.mjs), the same fallback scripts/k8s-render-overlays.mjs uses.
// local-vm is rendered from deploy/k8s/base: its overlay only adds Secrets from git-ignored *.env files
// and flag patches, none of which changes replicas or resources, and rendering it would need those files.
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { parseAllDocuments } from 'yaml';
import {
  envStates,
  fixedItem,
  stateText,
  sumItems,
  totalOf,
  unparkDecision,
  workloadsOf,
} from './k8s-budget.mjs';
import { linuxScript, linuxSync, repoPath, root } from './linux-host.mjs';

const ENV_NAMES = ['local-vm', 'dev', 'staging', 'prod'];

/** Kustomize folders per environment, and the namespaces of each (as in scripts/k8s-park.mjs). */
const ENV_TARGETS = {
  'local-vm': ['deploy/k8s/base'],
  dev: ['deploy/k8s/overlays/dev/apps', 'deploy/k8s/overlays/dev/data'],
  staging: ['deploy/k8s/overlays/staging/apps', 'deploy/k8s/overlays/staging/data'],
  prod: ['deploy/k8s/overlays/prod/apps', 'deploy/k8s/overlays/prod/data'],
};
export const ENV_NAMESPACES = {
  'local-vm': ['taxfiller', 'taxfiller-data'],
  dev: ['taxfiller-dev', 'taxfiller-dev-data'],
  staging: ['taxfiller-staging', 'taxfiller-staging-data'],
  prod: ['taxfiller-prod', 'taxfiller-prod-data'],
};
/** Platform tools whose manifests are in the repository. */
const PLATFORM_TARGETS = ['deploy/platform/gitea', 'deploy/platform/headlamp'];

/**
 * Things with no memory request in the repository, as measured or estimated MiB (override with the variables).
 * argocd: the upstream install manifest sets no requests and is a remote base, so it is not rendered here
 * (non-HA, no dex, no notifications: controller, repo-server, server, redis, applicationset).
 * system: k3s and its kube-system pods, ingress-nginx, cert-manager, metrics-server, the image registry
 * and the operating system; derived from the measured table in README.md ("VM used" minus the pods
 * counted in the environments).
 */
const FIXED_MIB = { argocd: 700, system: 2048 };

function envMib(name, fallback) {
  const v = Number(process.env[name]);
  return Number.isFinite(v) && v > 0 ? v : fallback;
}

function kustomize(dir) {
  const argv = ['kubectl', 'kustomize', dir];
  let r = spawnSync(argv[0], argv.slice(1), { cwd: root, encoding: 'utf8', maxBuffer: 1 << 28 });
  if (r.error) {
    const there = `${repoPath()}/${dir}`;
    r = linuxSync(['kubectl', 'kustomize', there], { encoding: 'utf8', maxBuffer: 1 << 28 });
  }
  if (r.error || r.status !== 0)
    throw new Error(`kustomize ${dir}: ${(r.stderr || r.error?.message || '').split('\n')[0]}`);
  return r.stdout;
}

/** Parsed objects of a folder. */
function renderObjects(dir) {
  return parseAllDocuments(kustomize(dir))
    .map((d) => d.toJS())
    .filter(Boolean);
}

/** Workloads of one or more folders; the objects of all folders are read together (HPA and LimitRange per namespace). */
function workloadsOfFolders(dirs) {
  return workloadsOf(dirs.flatMap((d) => renderObjects(d)));
}

/** The static budget: {envs: {name: total}, platform: total, base: total, workloads: {name: [...]}, problems: []}. */
export function staticBudget() {
  const problems = [];
  const envs = {};
  const workloads = {};
  for (const name of ENV_NAMES) {
    try {
      workloads[name] = workloadsOfFolders(ENV_TARGETS[name]);
      envs[name] = totalOf(workloads[name]);
    } catch (e) {
      problems.push(`${name}: ${e.message}`);
    }
  }
  const platformParts = PLATFORM_TARGETS.map((t) => {
    try {
      return totalOf(workloadsOfFolders([t]));
    } catch (e) {
      problems.push(`${path.basename(t)}: ${e.message}`);
      return fixedItem(0);
    }
  });
  const argocd = fixedItem(envMib('TAXFILLER_ARGOCD_MIB', FIXED_MIB.argocd));
  const platform = sumItems([...platformParts, argocd]);
  const system = fixedItem(envMib('TAXFILLER_SYSTEM_MIB', FIXED_MIB.system));
  return { envs, platform, system, base: sumItems([platform, system]), workloads, problems };
}

/** Read-only: "namespace name replicas parked" for every Deployment and StatefulSet of the environments; null when the cluster cannot be read. */
export function clusterLines() {
  const namespaces = Object.values(ENV_NAMESPACES).flat().join(',');
  const jsonpath =
    '{range .items[*]}{.metadata.namespace} {.metadata.name} {.spec.replicas} {.metadata.annotations.taxfiller\\.io/parked-replicas}{"\\n"}{end}';
  const r = linuxScript(`kubectl get deployment,statefulset -A -o jsonpath='${jsonpath}'`, {
    encoding: 'utf8',
    timeout: 30_000,
  });
  if (r.error || r.status !== 0) return null;
  const wanted = new Set(namespaces.split(','));
  return r.stdout.split('\n').filter((l) => wanted.has(l.trim().split(/\s+/)[0]));
}

/**
 * Prints which environments run, are parked or are absent, and whether local-vm (what k8s:up applies) fits next to
 * the others. Read-only and best effort: returns null and prints one line when the cluster or a render is unavailable.
 */
export function describeCluster(vmMib) {
  try {
    const lines = clusterLines();
    if (!lines) {
      console.log(
        'budget: cluster not readable (first install?), state of the environments skipped',
      );
      return null;
    }
    const b = staticBudget();
    const states = envStates(lines, ENV_NAMESPACES);
    console.log(`environments in the cluster:\n${stateText(states, b.envs)}`);
    const others = Object.keys(states).filter((e) => states[e] === 'running' && e !== 'local-vm');
    const decision = unparkDecision({
      env: 'local-vm',
      running: others,
      envs: b.envs,
      base: b.base,
      vmMib,
    });
    return { states, decision };
  } catch (e) {
    console.log(`budget: skipped (${e.message})`);
    return null;
  }
}
