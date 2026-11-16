// Memory (and CPU) per namespace from the metrics-server, plus the VM's own numbers.
//   pnpm k8s:mem            namespaces sorted by memory, then the VM totals
//   pnpm k8s:mem -- -v      also every pod
// Needs the metrics-server; if "kubectl top" says metrics are not available, see Y03 in
// scripts/vm-k8s-install.sh (recreate the pod in kube-system).
import { spawnSync } from 'node:child_process';

const verbose = process.argv.includes('-v');
const script = `
export KUBECONFIG="$HOME/.kube/config"
kubectl top pods -A --no-headers
`;
const r = spawnSync('wsl', ['-d', 'Ubuntu-24.04', '--', 'bash', '-s'], {
  input: script,
  encoding: 'utf8',
});
if (r.status !== 0) {
  console.error(r.stderr || 'kubectl top failed (metrics-server not ready?)');
  process.exit(1);
}

const perNs = new Map();
const pods = [];
for (const line of r.stdout.split('\n').filter(Boolean)) {
  const [ns, pod, cpu, mem] = line.trim().split(/\s+/);
  const entry = perNs.get(ns) ?? { cpu: 0, mem: 0, pods: 0 };
  entry.cpu += parseInt(cpu, 10);
  entry.mem += parseInt(mem, 10);
  entry.pods += 1;
  perNs.set(ns, entry);
  pods.push({ ns, pod, cpu, mem: parseInt(mem, 10) });
}

const rows = [...perNs.entries()].sort((a, b) => b[1].mem - a[1].mem);
const w = Math.max(9, ...rows.map(([ns]) => ns.length));
console.log(`${'namespace'.padEnd(w)}  pods  cpu(m)  mem(Mi)`);
for (const [ns, v] of rows) {
  console.log(
    `${ns.padEnd(w)}  ${String(v.pods).padStart(4)}  ${String(v.cpu).padStart(6)}  ${String(v.mem).padStart(7)}`,
  );
}
const total = rows.reduce((s, [, v]) => s + v.mem, 0);
console.log(
  `${'total'.padEnd(w)}  ${String(pods.length).padStart(4)}  ${String(rows.reduce((s, [, v]) => s + v.cpu, 0)).padStart(6)}  ${String(total).padStart(7)}`,
);
if (verbose) {
  for (const p of pods.sort((a, b) => b.mem - a.mem))
    console.log(`  ${p.ns}/${p.pod}  ${p.cpu}  ${p.mem}Mi`);
}

const vm = spawnSync('wsl', ['-d', 'Ubuntu-24.04', '--', 'free', '-m'], { encoding: 'utf8' });
const mem = vm.stdout
  .split('\n')
  .find((l) => l.startsWith('Mem:'))
  ?.trim()
  .split(/\s+/);
if (mem) console.log(`\nVM: total ${mem[1]} Mi, used ${mem[2]} Mi, available ${mem[6]} Mi`);
