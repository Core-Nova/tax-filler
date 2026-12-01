// Runs the cluster check on the Linux host, then checks that port 443 reaches this machine's localhost.
//   node scripts/k8s-check.mjs
import net from 'node:net';
import { runRepoScript } from './lib/linux-host.mjs';

const vmStatus = runRepoScript('vm-k8s-check.sh');

const forwarded = await new Promise((resolve) => {
  const socket = net.connect({ host: '127.0.0.1', port: 443, timeout: 5000 });
  socket.once('connect', () => (socket.destroy(), resolve(true)));
  socket.once('timeout', () => (socket.destroy(), resolve(false)));
  socket.once('error', () => resolve(false));
});
console.log(
  forwarded
    ? 'PASS  localhost:443 is forwarded to the cluster'
    : 'FAIL  localhost:443 not reachable',
);
process.exit(vmStatus === 0 && forwarded ? 0 : 1);
