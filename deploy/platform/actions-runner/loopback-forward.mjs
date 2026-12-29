// Sidecar of the VM runner pod (S16): forwards ports of 127.0.0.1 to Services of the cluster. Needed because Chromium
// resolves every *.localhost name to the loopback address itself, whatever DNS or /etc/hosts say, so the pod has to answer
// there. Plain TCP: TLS stays between the browser and ingress-nginx. A job also starts it itself, for Mailpit.
//   FORWARDS="443=host:443,8443=host:8443"   node loopback-forward.mjs            run
//   FORWARDS=... node loopback-forward.mjs --check                               exit 0 when every port accepts
import net from 'node:net';
import { pathToFileURL } from 'node:url';

/** "443=host:443,..." as [{listen, host, port}]; throws on anything else. */
export function parseForwards(text) {
  return (text ?? '')
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean)
    .map((entry) => {
      const m = /^(\d+)=([a-z0-9.-]+):(\d+)$/i.exec(entry);
      if (!m) throw new Error(`FORWARDS: cannot read "${entry}"`);
      return { listen: Number(m[1]), host: m[2], port: Number(m[3]) };
    });
}

/** Joins two sockets; when one fails or closes, the other is closed too. */
function join(client, upstream) {
  client.on('error', () => upstream.destroy());
  upstream.on('error', () => client.destroy());
  client.on('close', () => upstream.destroy());
  upstream.on('close', () => client.destroy());
  client.pipe(upstream).pipe(client);
}

/** Listens on 127.0.0.1 for one forward; resolves with the server once it accepts connections. */
export function startForward({ listen, host, port }) {
  const server = net.createServer((client) => join(client, net.connect({ host, port })));
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(listen, '127.0.0.1', () => resolve(server));
  });
}

/** True when 127.0.0.1:port accepts a connection. */
export function accepts(port) {
  return new Promise((resolve) => {
    const socket = net.connect({ host: '127.0.0.1', port });
    socket.once('connect', () => (socket.destroy(), resolve(true)));
    socket.once('error', () => resolve(false));
  });
}

async function main(argv) {
  const forwards = parseForwards(process.env.FORWARDS);
  if (forwards.length === 0) throw new Error('FORWARDS is empty');
  if (argv.includes('--check')) {
    const up = await Promise.all(forwards.map((f) => accepts(f.listen)));
    process.exit(up.every(Boolean) ? 0 : 1);
  }
  await Promise.all(forwards.map(startForward));
  process.on('SIGTERM', () => process.exit(0));
  process.stdout.write(
    `forwarding ${forwards.map((f) => `${f.listen} to ${f.host}:${f.port}`).join(', ')}\n`,
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main(process.argv.slice(2));
}
