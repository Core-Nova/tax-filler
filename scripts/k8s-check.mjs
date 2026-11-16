// Runs the VM-side cluster check, then checks from Windows that port 443 is forwarded to localhost.
//   node scripts/k8s-check.mjs
import { spawnSync } from 'node:child_process';
import net from 'node:net';

const vm = spawnSync(
  'wsl',
  [
    '-d',
    'Ubuntu-24.04',
    '--',
    'bash',
    '-c',
    "tr -d '\r' < /mnt/c/Users/fiher/coding/tax-filler/scripts/vm-k8s-check.sh | bash",
  ],
  { stdio: 'inherit' },
);

const forwarded = await new Promise((resolve) => {
  const socket = net.connect({ host: '127.0.0.1', port: 443, timeout: 5000 });
  socket.once('connect', () => (socket.destroy(), resolve(true)));
  socket.once('timeout', () => (socket.destroy(), resolve(false)));
  socket.once('error', () => resolve(false));
});
console.log(
  forwarded
    ? 'PASS  Windows localhost:443 is forwarded to the VM'
    : 'FAIL  Windows localhost:443 not reachable',
);
process.exit(vm.status === 0 && forwarded ? 0 : 1);
