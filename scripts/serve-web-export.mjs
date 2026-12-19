// Serves an `expo export --platform web` folder, for the Playwright job of CI (S04) and for a local check of the export.
// Same lookup as infra/docker/client-nginx.conf: the file, <file>.html, <file>/index.html, then /index.html (the router).
// Usage: node scripts/serve-web-export.mjs [--dir apps/client/dist] [--port 8082]
import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.ttf': 'font/ttf',
  '.woff2': 'font/woff2',
  '.map': 'application/json',
};

const isFile = (path) => existsSync(path) && statSync(path).isFile();

/** The file that answers a URL path, or undefined when the path leaves the folder. */
export function resolveRequest(dir, urlPath) {
  const root = resolve(dir);
  const clean = normalize(decodeURIComponent(urlPath.split('?')[0])).replace(/^([/\\])+/, '');
  const target = resolve(root, clean);
  if (target !== root && !target.startsWith(root + sep)) return undefined;
  for (const candidate of [target, `${target}.html`, join(target, 'index.html')]) {
    if (isFile(candidate)) return candidate;
  }
  return join(root, 'index.html');
}

export function serve(dir, port) {
  const server = createServer((request, response) => {
    const file = resolveRequest(dir, request.url ?? '/');
    if (!file || !isFile(file)) {
      response.writeHead(404).end();
      return;
    }
    response.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' });
    createReadStream(file).pipe(response);
  });
  server.listen(port, '127.0.0.1');
  return server;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const value = (name, fallback) => (args.includes(name) ? args[args.indexOf(name) + 1] : fallback);
  serve(value('--dir', 'apps/client/dist'), Number(value('--port', '8082')));
  console.log(`[serve-web-export] http://localhost:${value('--port', '8082')}`);
}
