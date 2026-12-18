// API documentation portal (OP09): one self-contained page per OpenAPI contract, an events page from the AsyncAPI
// file and an index, written to build/api-docs/ (git-ignored). Works offline: the Redoc script that Redocly links from
// its CDN is copied from node_modules into assets/ and the pages point at that copy.
//
//   pnpm docs:api
//
// The portal is INTERNAL: the contracts describe admin and internal routes. See contracts/README.md.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OPENAPI_DIR = 'contracts/openapi';
const EVENTS_FILE = 'contracts/asyncapi/events.yaml';
const OUT_DIR = 'build/api-docs';
const CDN_SCRIPT =
  /<script src="https:\/\/cdn\.redocly\.com\/redoc\/v[^"/]+\/bundles\/redoc\.standalone\.js"><\/script>/;
const DESIGN_ONLY = /design contract|design only|not built yet/i;
const CONCURRENCY = 4;

/** The OpenAPI files of a folder, sorted by name. */
export function discoverContracts(dir) {
  return fs
    .readdirSync(dir)
    .filter((name) => name.endsWith('.yaml'))
    .sort()
    .map((name) => name.slice(0, -'.yaml'.length));
}

/** True when the contract says it is a design that no service serves yet (marker `x-design-only` or its description). */
export function isDesignOnly(doc) {
  if (doc?.['x-design-only'] === true) return true;
  return DESIGN_ONLY.test(String(doc?.info?.description ?? '').slice(0, 600));
}

/** `{name, title, version, designOnly, paths}` of one parsed OpenAPI document. */
export function summarise(name, doc) {
  return {
    name,
    title: doc?.info?.title ?? name,
    version: doc?.info?.version ?? '',
    designOnly: isDesignOnly(doc),
    paths: Object.keys(doc?.paths ?? {}).length,
  };
}

/** The channels of a parsed AsyncAPI document: key, address, first line of the description and message names. */
export function channelRows(doc) {
  return Object.entries(doc?.channels ?? {}).map(([key, channel]) => ({
    key,
    address: channel.address ?? '',
    summary: String(channel.description ?? '')
      .trim()
      .split(/\n\s*\n/)[0]
      .replace(/\s+/g, ' '),
    messages: Object.keys(channel.messages ?? {}),
    deprecated: /^DEPRECATED/i.test(String(channel.description ?? '').trim()),
  }));
}

export function escapeHtml(text) {
  return String(text).replace(
    /[&<>"]/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c],
  );
}

const STYLE = `body{font:16px/1.5 system-ui,sans-serif;max-width:60rem;margin:2rem auto;padding:0 1rem;color:#1b1f23}
table{border-collapse:collapse;width:100%}th,td{border-bottom:1px solid #d0d7de;padding:.4rem .6rem;text-align:left;vertical-align:top}
.badge{background:#fff3cd;border:1px solid #d4a72c;border-radius:.4rem;padding:0 .4rem;font-size:.8rem}
.warn{background:#ffeef0;border:1px solid #cf222e;padding:.6rem 1rem;border-radius:.4rem}code{font-size:.9rem}`;

function page(title, body) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${escapeHtml(title)}</title><style>${STYLE}</style></head><body>${body}</body></html>\n`;
}

function contractRow(c) {
  const badge = c.designOnly ? ' <span class="badge">design only, not served</span>' : '';
  const link = `<a href="${escapeHtml(c.name)}.html">${escapeHtml(c.title)}</a>`;
  return `<tr><td>${link}${badge}</td><td><code>${escapeHtml(c.name)}.yaml</code></td><td>${escapeHtml(c.version)}</td><td>${c.paths}</td></tr>`;
}

/** The index page: the contracts (with the design-only badge), the events page and the internal-use warning. */
export function renderIndex(contracts) {
  const rows = contracts.map(contractRow).join('');
  return page(
    'tax-filler API documentation',
    `<h1>tax-filler API documentation</h1>
<p class="warn"><strong>Internal.</strong> These contracts include admin and internal routes. Do not publish this folder.</p>
<h2>OpenAPI contracts</h2>
<table><thead><tr><th>Service</th><th>File</th><th>Version</th><th>Paths</th></tr></thead><tbody>${rows}</tbody></table>
<h2>Events</h2><p><a href="events.html">Event channels (AsyncAPI)</a></p>`,
  );
}

/** The events page: one table row per channel. */
export function renderEvents(rows) {
  const body = rows
    .map((r) => {
      const flag = r.deprecated ? ' <span class="badge">deprecated</span>' : '';
      const name = escapeHtml(r.key) + flag;
      const cells = [
        `<code>${escapeHtml(r.address)}</code>`,
        escapeHtml(r.summary),
        escapeHtml(r.messages.join(', ')),
      ];
      return `<tr><td>${name}</td>${cells.map((c) => `<td>${c}</td>`).join('')}</tr>`;
    })
    .join('');
  return page(
    'tax-filler event channels',
    `<p><a href="index.html">Index</a></p><h1>Event channels</h1><p>Generated from <code>${EVENTS_FILE}</code>; the file has the payloads.</p>
<table><thead><tr><th>Channel</th><th>Subject</th><th>Description</th><th>Messages</th></tr></thead><tbody>${body}</tbody></table>`,
  );
}

/** Points the Redoc script of a Redocly page at the local copy (`assets/redoc.standalone.js`). */
export function localiseScript(html) {
  return html.replace(CDN_SCRIPT, '<script src="assets/redoc.standalone.js"></script>');
}

function redocPaths() {
  const req = createRequire(path.join(ROOT, 'package.json'));
  const cli = path.dirname(req.resolve('@redocly/cli/package.json'));
  const bin = path.join(cli, 'bin', 'cli.js');
  const redoc = path.join(
    path.dirname(createRequire(path.join(cli, 'package.json')).resolve('redoc/package.json')),
    'bundles',
    'redoc.standalone.js',
  );
  return { bin, redoc };
}

function buildOne(bin, name) {
  const out = path.join(OUT_DIR, `${name}.html`);
  const args = [
    bin,
    'build-docs',
    `${OPENAPI_DIR}/${name}.yaml`,
    '-o',
    out,
    '--disableGoogleFont',
    '--config',
    'contracts/redocly.yaml',
  ];
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, args, { cwd: ROOT, stdio: ['ignore', 'ignore', 'pipe'] });
    let err = '';
    child.stderr.on('data', (d) => (err += d));

    child.on('close', (code) =>
      code === 0 ? resolve(out) : reject(new Error(`${name}: redocly exited ${code}\n${err}`)),
    );
  });
}

async function drain(bin, queue) {
  for (let name = queue.shift(); name; name = queue.shift()) await buildOne(bin, name);
}

async function buildAll(bin, names) {
  const queue = [...names];
  const workers = [];
  for (let i = 0; i < CONCURRENCY; i += 1) workers.push(drain(bin, queue));
  await Promise.all(workers);
}

function readYaml(file) {
  return parse(fs.readFileSync(path.join(ROOT, file), 'utf8'));
}

function localisePages(names) {
  for (const name of names) {
    const file = path.join(ROOT, OUT_DIR, `${name}.html`);
    fs.writeFileSync(file, localiseScript(fs.readFileSync(file, 'utf8')));
  }
}

export async function main() {
  process.chdir(ROOT);
  const names = discoverContracts(path.join(ROOT, OPENAPI_DIR));
  const { bin, redoc } = redocPaths();
  fs.rmSync(path.join(ROOT, OUT_DIR), { recursive: true, force: true });
  fs.mkdirSync(path.join(ROOT, OUT_DIR, 'assets'), { recursive: true });
  await buildAll(bin, names);
  localisePages(names);
  fs.copyFileSync(redoc, path.join(ROOT, OUT_DIR, 'assets', 'redoc.standalone.js'));
  const contracts = names.map((n) => summarise(n, readYaml(`${OPENAPI_DIR}/${n}.yaml`)));
  fs.writeFileSync(path.join(ROOT, OUT_DIR, 'index.html'), renderIndex(contracts));
  fs.writeFileSync(
    path.join(ROOT, OUT_DIR, 'events.html'),
    renderEvents(channelRows(readYaml(EVENTS_FILE))),
  );
  console.log(`api-docs: ${names.length + 2} pages in ${OUT_DIR} (open ${OUT_DIR}/index.html)`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => {
    console.error(e.message);
    process.exit(1);
  });
}
