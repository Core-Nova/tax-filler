// Static memory budget of the cluster, from the rendered manifests (no cluster access).
//   pnpm k8s:budget                 table per environment, the platform and which combinations fit
//   pnpm k8s:budget -- --vm-gb 22   VM memory in GiB (default 15, on macOS 20; or the variable TAXFILLER_VM_GB)
//   pnpm k8s:budget -- -v           also every workload of every environment
// Figures are memory requests x replicas (HPA minReplicas where there is an HPA); "lim" is the same with
// limits, the worst case. Platform = Gitea, Headlamp (rendered) and Argo CD (estimate); the system share is
// k3s, ingress-nginx, cert-manager and the operating system (estimates, see scripts/lib/k8s-budget-render.mjs).
import { fitTable, fitText, itemsTable, vmMibFrom } from './lib/k8s-budget.mjs';
import { staticBudget } from './lib/k8s-budget-render.mjs';

const args = process.argv.slice(2);
const valueOf = (flag) => {
  const i = args.findIndex((a) => a === flag || a.startsWith(`${flag}=`));
  if (i < 0) return undefined;
  return args[i].includes('=') ? args[i].split('=')[1] : args[i + 1];
};

function main() {
  const vmMib = vmMibFrom(valueOf('--vm-gb'), process.env.TAXFILLER_VM_GB);
  const b = staticBudget();
  const items = [
    ...Object.entries(b.envs).map(([name, total]) => ({ name, total })),
    { name: 'platform', total: b.platform },
    { name: 'system', total: b.system },
  ];
  console.log(`VM memory ${(vmMib / 1024).toFixed(1)} GiB\n`);
  console.log(itemsTable(items));
  if (args.includes('-v')) {
    for (const [name, list] of Object.entries(b.workloads)) {
      console.log(`\n${name}`);
      for (const w of [...list].sort((x, y) => y.requestMib - x.requestMib)) {
        console.log(
          `  ${w.namespace}/${w.name} x${w.replicas}  req ${Math.round(w.requestMib)}  lim ${Math.round(w.limitMib)}`,
        );
      }
    }
  }
  console.log('\nCombinations (platform and system always run; fits = requests within the VM)\n');
  console.log(fitText(fitTable({ envs: b.envs, base: b.base, vmMib }), vmMib));
  for (const p of b.problems) console.log(`\nnot counted: ${p}`);
  return b.problems.length ? 1 : 0;
}

try {
  process.exitCode = main();
} catch (e) {
  console.error(e.message);
  process.exitCode = 2;
}
