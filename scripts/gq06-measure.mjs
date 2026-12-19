// GQ06: measure REST against the GraphQL pilot for the taxpayer Home and one questionnaire step (ADR 0003,
// "What GQ06 must measure"). Starts nothing by itself against a running stack.
//
//   Against a running BFF (read-only requests; needs bff.graphql on for that session, else the GraphQL arms are 404):
//     GQ06_COOKIE='<cookie name>=<value>' GQ06_CSRF='<csrf token>' node scripts/gq06-measure.mjs --base http://localhost:8080
//     (or GQ06_BEARER='<access token>' for a bearer session). The session comes from the dev stack's test sign-in
//     with a synthetic user; it is read from the environment and never printed or written.
//   Without a stack (BFF only, stubbed services, the way apps/bff tests build it), on a free port:
//     pnpm --filter @taxfiller/bff exec tsx ../../scripts/gq06-measure.mjs --in-process [--flags-from http://localhost:8080]
//
// Options: --runs 30  --warmup 5  --out <file.md>  --case <uuid>  --writes (also time the PUT answer; in-process only by default)
//
// What is measured per arm: requests, sequential round trips, request and response bytes (as sent, and what gzip
// would give: the BFF does not compress), wall time on loopback (median, p75, p95), and a modelled time on a slow
// phone profile from the measured bytes and rounds. The "REST improved" arm is a model (the bootstrap endpoint does
// not exist yet) built from the measured requests. Pure helpers are exported for node --test.
import { gunzipSync, gzipSync } from 'node:zlib';
import { request } from 'node:http';
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** The slow phone profile of the ADR: about 400 ms round trip, 400 kbit/s. */
export const SLOW = { rttMs: 400, kbps: 400 };

// ---- pure helpers ---------------------------------------------------------------------------------------------

/** Percentile by the nearest-rank method; `p` in 0..100. */
export function percentile(values, p) {
  if (values.length === 0) return NaN;
  const sorted = [...values].sort((a, b) => a - b);
  const rank = Math.max(1, Math.ceil((p / 100) * sorted.length));
  return sorted[rank - 1];
}

export function summarize(values) {
  return {
    median: percentile(values, 50),
    p75: percentile(values, 75),
    p90: percentile(values, 90),
    p95: percentile(values, 95),
  };
}

/** Size on the wire of an HTTP/1.1 request head plus body. */
export function requestBytes(method, urlPath, headers, bodyLength) {
  const head = `${method} ${urlPath} HTTP/1.1\r\n`;
  const lines = Object.entries(headers).map(([k, v]) => `${k}: ${v}\r\n`);
  return Buffer.byteLength(head + lines.join('') + '\r\n') + bodyLength;
}

/** Size on the wire of an HTTP/1.1 response head plus body; `rawHeaders` is Node's flat name/value list. */
export function responseBytes(statusCode, statusMessage, rawHeaders, bodyLength) {
  let head = `HTTP/1.1 ${statusCode} ${statusMessage}\r\n`;
  for (let i = 0; i < rawHeaders.length; i += 2)
    head += `${rawHeaders[i]}: ${rawHeaders[i + 1]}\r\n`;
  return Buffer.byteLength(head + '\r\n') + bodyLength;
}

/** Bytes of the body gzip would send (the BFF sends it as it is today). */
export function gzipLength(buffer) {
  return gzipSync(buffer).length;
}

/**
 * Modelled time on a slow link: each round costs one round trip plus the time to move all of its bytes (the requests
 * of a round share the link). Connection set-up and TLS are left out, so this is a lower bound for every arm.
 */
export function slowMs(roundBytes, profile = SLOW) {
  return roundBytes.reduce((sum, bytes) => sum + profile.rttMs + (bytes * 8) / profile.kbps, 0);
}

/** Sums the per-request figures of one pass over an arm. */
const sumOf = (flat, key) => flat.reduce((s, r) => s + r[key], 0);

export function totals(rounds) {
  const flat = rounds.flat();
  return {
    requests: flat.length,
    rounds: rounds.length,
    reqBytes: sumOf(flat, 'reqBytes'),
    resBytes: sumOf(flat, 'resBytes'),
    gzBytes: sumOf(flat, 'reqBytes') + sumOf(flat, 'resGzBytes'),
  };
}

/** Bytes moved in each round (requests plus responses), raw or with gzip bodies. */
export function bytesPerRound(rounds, gzip) {
  return rounds.map((round) =>
    round.reduce((s, r) => s + r.reqBytes + (gzip ? r.resGzBytes : r.resBytes), 0),
  );
}

/**
 * "REST improved" as a model (ADR 0003, option A): one bootstrap answer replaces me, flags, firm me and portal home
 * (its bytes are the sum of theirs, an upper bound), then home, cases and jurisdictions in one round.
 * `first` is one measured pass of the REST today arm: rounds of [me],[flags,jurisdictions,firmMe],[portal],[home,cases].
 */
export function improvedRounds(first) {
  const [[me], [flags, jurisdictions, firmMe], [portal], last] = first;
  const boot = [me, flags, firmMe, portal];
  const merged = {
    reqBytes: boot[0].reqBytes,
    resBytes: boot.reduce((s, r) => s + r.resBytes, 0),
    resGzBytes: boot.reduce((s, r) => s + r.resGzBytes, 0),
  };
  return [[merged], [...last, jurisdictions]];
}

/** The ADR's thresholds on Home: confirm REST if GraphQL saves under one round trip or under 300 ms. */
export function decide(improved, graphql, thresholds = { rounds: 1, ms: 300 }) {
  const savedRounds = improved.rounds - graphql.rounds;
  const savedMs = improved.slowMs - graphql.slowMs;
  const goes = savedRounds >= thresholds.rounds && savedMs >= thresholds.ms;
  return { savedRounds, savedMs, outcome: goes ? 'go' : 'no-go' };
}

const fmt = (n) => (Number.isFinite(n) ? n.toFixed(1) : '-');

/** One markdown table of arm results. */
export function renderTable(rows) {
  const head =
    '| Arm | Requests | Round trips | Request bytes | Response bytes | With gzip bytes | Loopback ms (median / p75 / p90 / p95) | Slow profile ms (raw / gzip) |';
  const sep = '| --- | ---: | ---: | ---: | ---: | ---: | --- | --- |';
  const body = rows.map((r) => {
    const t = r.time
      ? `${fmt(r.time.median)} / ${fmt(r.time.p75)} / ${fmt(r.time.p90)} / ${fmt(r.time.p95)}`
      : 'n/a (model)';
    return `| ${r.name} | ${r.requests} | ${r.rounds} | ${r.reqBytes} | ${r.resBytes} | ${r.gzBytes} | ${t} | ${Math.round(r.slowRaw)} / ${Math.round(r.slowGz)} |`;
  });
  return [head, sep, ...body].join('\n');
}

// ---- arms -----------------------------------------------------------------------------------------------------

/** The persisted id of an operation by name, from the generated allow list. */
export function persistedId(name) {
  const file = path.join(ROOT, 'contracts', 'graphql', 'persisted-operations.json');
  const found = Object.entries(JSON.parse(readFileSync(file, 'utf8'))).find(
    ([, v]) => v.name === name,
  );
  if (!found) throw new Error(`no persisted operation named ${name}`);
  return found[0];
}

const get = (p) => ({ method: 'GET', path: p });
const gql = (id) => ({
  method: 'POST',
  path: '/api/graphql',
  body: JSON.stringify({ extensions: { persistedQuery: { version: 1, sha256Hash: id } } }),
});

/** The calls the client makes for Home today, in its gating order (ADR 0003, "What a screen costs today"). */
export function restHomeRounds() {
  return [
    [get('/api/v1/me')],
    [get('/api/v1/flags'), get('/api/v1/jurisdictions'), get('/api/firm/v1/me')],
    [get('/api/portal/v1/home')],
    [get('/api/v1/home'), get('/api/v1/cases')],
  ];
}

/** Same gates, but the last three calls become the one HomeScreen query. */
export function graphqlClientFlowRounds(id) {
  return [restHomeRounds()[0], restHomeRounds()[1], [gql(id)]];
}

/** Best case for GraphQL: the flag read first (it decides which API the screen uses), then the one query. */
export function graphqlBestRounds(id) {
  return [[get('/api/v1/flags')], [gql(id)]];
}

export function stepRounds(caseId, writes) {
  const open = [[get(`/api/v1/cases/${caseId}/interview`)]];
  const answer = {
    method: 'PUT',
    path: `/api/v1/cases/${caseId}/answers/R1`,
    body: JSON.stringify({ value: 'employee' }),
    headers: { 'if-match': '"7"' },
  };
  return { open, answer: writes ? [[answer]] : null };
}

// ---- running --------------------------------------------------------------------------------------------------

/** Request headers of a spec: the session (cookie and CSRF, or bearer) and the client's usual headers. */
export function headersFor(spec, session, host) {
  const h = { host, 'accept-encoding': 'gzip', 'accept-language': 'bg', ...spec.headers };
  if (session.bearer) h.authorization = `Bearer ${session.bearer}`;
  else {
    if (session.cookie) h.cookie = session.cookie;
    if (spec.method !== 'GET' && session.csrf) h['x-csrf-token'] = session.csrf;
  }
  if (spec.body !== undefined) {
    h['content-type'] = 'application/json';
    h['content-length'] = Buffer.byteLength(spec.body);
  }
  return h;
}

/** One request; resolves with sizes and elapsed ms. Neither headers nor bodies are kept. */
export function callOnce(base, spec, session) {
  const url = new URL(base);
  const headers = headersFor(spec, session, url.host);
  const started = performance.now();
  return new Promise((resolve, reject) => {
    const req = request(
      { host: url.hostname, port: url.port, method: spec.method, path: spec.path, headers },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () =>
          resolve(sizes(spec, headers, res, Buffer.concat(chunks), performance.now() - started)),
        );
      },
    );
    req.on('error', reject);
    req.end(spec.body);
  });
}

/** The error codes of a GraphQL answer (never the data): an arm that errors must not pass for a measurement. */
export function graphqlErrorCodes(body, encoded) {
  try {
    const json = JSON.parse((encoded ? gunzipSync(body) : body).toString('utf8'));
    return (json.errors ?? []).map((e) => e.extensions?.code ?? 'error');
  } catch {
    return ['unparsable'];
  }
}

function sizes(spec, headers, res, body, ms) {
  const bodyLen = spec.body === undefined ? 0 : Buffer.byteLength(spec.body);
  const encoded = res.headers['content-encoding'] === 'gzip';
  return {
    status: res.statusCode,
    graphqlErrors: spec.path === '/api/graphql' ? graphqlErrorCodes(body, encoded) : [],
    ms,
    reqBytes: requestBytes(spec.method, spec.path, headers, bodyLen),
    resBytes: responseBytes(res.statusCode, res.statusMessage, res.rawHeaders, body.length),
    resGzBytes: responseBytes(
      res.statusCode,
      res.statusMessage,
      res.rawHeaders,
      encoded ? body.length : gzipLength(body),
    ),
  };
}

/** One pass over an arm: the rounds in order, the requests of a round in parallel. */
export async function runOnce(base, rounds, session) {
  const started = performance.now();
  const done = [];
  for (const round of rounds)
    done.push(await Promise.all(round.map((s) => callOnce(base, s, session))));
  return { done, ms: performance.now() - started };
}

/** Warm-up passes, then `runs` timed passes; the bytes come from the last pass (they do not vary). */
export async function measureArm(base, name, rounds, session, { runs, warmup }) {
  for (let i = 0; i < warmup; i++) await runOnce(base, rounds, session);
  const times = [];
  let last;
  for (let i = 0; i < runs; i++) {
    last = await runOnce(base, rounds, session);
    times.push(last.ms);
  }
  return row(name, last.done, summarize(times));
}

export function row(name, done, time) {
  const t = totals(done);
  const slowRaw = slowMs(bytesPerRound(done, false));
  const slowGz = slowMs(bytesPerRound(done, true));
  return {
    name,
    ...t,
    time,
    slowRaw,
    slowGz,
    statuses: done.flat().map((r) => r.status),
    gqlErrors: done.flat().flatMap((r) => r.graphqlErrors),
  };
}

/** HTTP statuses and GraphQL error codes seen per arm, so a failing arm cannot pass for a measurement. */
const uniq = (xs) => [...new Set(xs)].join(',') || 'none';

export function statusLine(rows) {
  const status = rows.map((r) => uniq(r.statuses)).join(' | ');
  const codes = rows.map((r) => uniq(r.gqlErrors)).join(' | ');
  return `HTTP statuses per Home arm: ${status}; GraphQL error codes: ${codes}`;
}

// ---- in-process BFF (stubbed services) ------------------------------------------------------------------------

/** Value of `--name value`, or the default. */
export function option(argv, name, fallback) {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 && argv[i + 1] !== undefined ? argv[i + 1] : fallback;
}

async function realFlags(url) {
  const res = await fetch(`${url}/api/v1/flags`);
  return (await res.json()).flags;
}

const here = (rel) => import(pathToFileURL(path.join(ROOT, rel)).href);

/** Synthetic fixtures: shapes of the real answers, no personal data. Bytes depend on them; the ADR says so. */
const label = (bg, en) => ({ bg, en });

export function fixtures(caseBody) {
  const cases = [2024, 2025, 2026].map((taxYear, i) =>
    caseBody({
      id: `3f2a9c1e-5b7d-4e8a-9c21-7d4e5f6a8b9${i}`,
      taxYear,
      country: 'BG',
      kind: 'original',
    }),
  );
  const choices = ['employee', 'freelancer', 'landlord', 'other'].map((k) => ({
    value: k,
    label: label(`\u041e\u0442\u0433\u043e\u0432\u043e\u0440 ${k}`, `Answer ${k}`),
  }));
  const question = {
    key: 'R1',
    type: 'choice',
    label: label(
      '\u041a\u0430\u043a\u044a\u0432 \u0435 \u043e\u0441\u043d\u043e\u0432\u043d\u0438\u044f\u0442 \u0432\u0438 \u0434\u043e\u0445\u043e\u0434 \u043f\u0440\u0435\u0437 \u0433\u043e\u0434\u0438\u043d\u0430\u0442\u0430?',
      'What was your main income during the year?',
    ),
    help: label(
      '\u0418\u0437\u0431\u0435\u0440\u0435\u0442\u0435 \u0435\u0434\u0438\u043d \u043e\u0442\u0433\u043e\u0432\u043e\u0440. \u041c\u043e\u0436\u0435 \u0434\u0430 \u0433\u043e \u0441\u043c\u0435\u043d\u0438\u0442\u0435 \u043f\u043e-\u043a\u044a\u0441\u043d\u043e.',
      'Pick one. You can change it later.',
    ),
    choices,
  };
  const step = {
    case: caseBody(),
    step: { done: false, progress: { answered: 6, total: 17 }, question },
  };
  const missing = [
    {
      kind: 'DETAIL',
      key: 'egn',
      reason: label('\u041b\u0438\u043f\u0441\u0432\u0430', 'Missing'),
    },
  ];
  return {
    cases,
    step,
    missing: { case: caseBody(), currency: 'EUR', missing },
    documents: { documents: [{ documentId: 'd1' }] },
    jurisdictions: [
      { country: 'BG', taxYear: 2026, languages: ['bg', 'en'], currency: 'EUR' },
      { country: 'XT', taxYear: 2026, languages: ['en'], currency: 'EUR' },
    ],
  };
}

const SERVICES = [
  'finish',
  'home',
  'prepare',
  'firmAccount',
  'firmScreens',
  'records',
  'portal',
  'jurisdictions',
];

async function loadModules() {
  const [app, cfg, ses, fin, firm, access, ...svc] = await Promise.all([
    here('apps/bff/src/app.ts'),
    here('apps/bff/src/config.ts'),
    here('apps/bff/src/session.ts'),
    here('apps/bff/test/finishHarness.ts'),
    here('apps/bff/test/firmHarness.ts'),
    here('apps/bff/src/clients/portalAccessStore.ts'),
    ...SERVICES.map((n) => here(`apps/bff/src/services/${n}.ts`)),
  ]);
  return {
    app,
    cfg,
    ses,
    fin,
    firm,
    access,
    svc: Object.fromEntries(SERVICES.map((n, i) => [n, svc[i]])),
  };
}

async function signedInStore(m) {
  const { firm, fin, ses } = m;
  const store = new ses.MemorySessionStore(() => firm.START);
  await store.set(
    {
      id: 'sess-1',
      userId: 'user-1',
      roles: ['TAX_USER'],
      accessToken: firm.jwt({}),
      refreshToken: 'r',
      accessExpiresAt: firm.START + 3_600_000,
      csrfToken: fin.CSRF,
      createdAt: firm.START,
      lastSeenAt: firm.START,
    },
    1800,
  );
  return store;
}

function filingStubs(m, fx) {
  const fake = new m.fin.FakeFiling([]);
  fake.by.listCases = { status: 200, body: fx.cases };
  fake.by.interview = { status: 200, body: fx.step };
  fake.by.missing = { status: 200, body: fx.missing };
  fake.by.caseDocuments = { status: 200, body: fx.documents };
  const client = {
    listCases: (t) => fake.listCases(t),
    interview: (t, id) => fake.interview(t, id),
    answer: async () => ({ status: 200, body: fx.step }),
  };
  return { fake, client };
}

/** The BFF with stub services on a free port, as apps/bff tests build it, plus the questionnaire calls. */
export async function startInProcess(flagsFrom) {
  const m = await loadModules();
  const fx = fixtures(m.fin.caseBody);
  const { fake, client } = filingStubs(m, fx);
  const flags = flagsFrom ? await realFlags(flagsFrom) : {};
  const up = new m.firm.FakeFirmUpstream();
  const sv = m.svc;
  const config = m.cfg.loadConfig({ LOG_LEVEL: 'silent' });
  const engine = { list: async () => ({ status: 200, body: fx.jurisdictions }) };
  const server = await m.app.buildApp({
    config,
    store: await signedInStore(m),
    oidc: m.firm.firmOidc,
    filing: client,
    documents: m.fin.unusedDocs,
    flags: { forSubject: async () => ({ flags: { ...flags, 'bff.graphql': true }, revision: 1 }) },
    jurisdictions: new sv.jurisdictions.JurisdictionsService(engine, 600_000),
    finish: {
      finish: new sv.finish.FinishService(fake, new m.fin.FakeSubmission([])),
      prepare: new sv.prepare.PrepareService(fake, new m.fin.FakeSubmission([])),
      home: new sv.home.HomeService(fake),
    },
    firm: {
      records: new sv.records.RecordProxy(up),
      screens: new sv.firmScreens.FirmScreenService(up, { timeoutMs: 2000 }),
      account: new sv.firmAccount.FirmAccountService(up, 2000),
    },
    portal: new sv.portal.PortalService(up, new m.access.MemoryPortalAccessStore(), {
      timeoutMs: 2000,
      now: () => m.firm.START,
      newKey: () => m.firm.FILE_KEY,
    }),
    now: () => m.firm.START,
  });
  await server.listen({ port: 0, host: '127.0.0.1' });
  const session = { cookie: `${m.cfg.sessionCookieName(config)}=sess-1`, csrf: m.fin.CSRF };
  return {
    server,
    session,
    base: `http://127.0.0.1:${server.server.address().port}`,
    caseId: fx.cases[2].id,
  };
}

// ---- main -----------------------------------------------------------------------------------------------------

function gitHead() {
  return execFileSync('git', ['rev-parse', '--short', 'HEAD'], {
    cwd: ROOT,
    encoding: 'utf8',
  }).trim();
}

async function measureAll(base, session, caseId, opts) {
  const id = persistedId('HomeScreen');
  const home = [
    ['REST today (client gating order)', restHomeRounds()],
    [
      'GraphQL, client gating order (me, flags + jurisdictions + firm me, then HomeScreen)',
      graphqlClientFlowRounds(id),
    ],
    ['GraphQL, best case (flags, then HomeScreen)', graphqlBestRounds(id)],
  ];
  const rows = [];
  for (const [name, rounds] of home) rows.push(await measureArm(base, name, rounds, session, opts));
  const steps = stepRounds(caseId, opts.writes);
  const stepRows = [
    await measureArm(base, 'REST: open a step (GET interview)', steps.open, session, opts),
  ];
  if (steps.answer)
    stepRows.push(
      await measureArm(base, 'REST: answer a step (PUT answers/R1)', steps.answer, session, opts),
    );
  return { rows, stepRows };
}

/** Adds the modelled "REST improved" row from one measured pass of REST today. */
async function improvedRow(base, session) {
  const first = await runOnce(base, restHomeRounds(), session);
  return row(
    'REST improved (model: bootstrap answer, then home, cases, jurisdictions)',
    improvedRounds(first.done),
    null,
  );
}

function report(meta, rows, stepRows, improved) {
  const verdictRow = rows[2];
  const verdict = decide(
    { rounds: improved.rounds, slowMs: improved.slowGz },
    { rounds: verdictRow.rounds, slowMs: verdictRow.slowGz },
  );
  const lines = [
    `Measured ${meta.date} at commit ${meta.commit}; ${meta.where}; ${meta.runs} runs after ${meta.warmup} warm-up passes per arm.`,
    '',
    '### Home',
    renderTable([rows[0], improved, rows[1], rows[2]]),
    '',
    '### One questionnaire step (REST only: the pilot has no GraphQL field for it)',
    renderTable(stepRows),
    '',
    `Decision input: best-case GraphQL saves ${verdict.savedRounds} round trip(s) and ${Math.round(verdict.savedMs)} ms on the slow profile (gzip bodies) over REST improved -> ${verdict.outcome}.`,
  ];
  return lines.join('\n');
}

async function main(argv) {
  const opts = {
    runs: Number(option(argv, 'runs', 30)),
    warmup: Number(option(argv, 'warmup', 5)),
    writes: argv.includes('--writes') || argv.includes('--in-process'),
  };
  let started = null;
  let base = option(argv, 'base', 'http://localhost:8080');
  let session = {
    cookie: process.env.GQ06_COOKIE,
    csrf: process.env.GQ06_CSRF,
    bearer: process.env.GQ06_BEARER,
  };
  let caseId = option(argv, 'case', '00000000-0000-4000-8000-000000000000');
  if (argv.includes('--in-process')) {
    started = await startInProcess(option(argv, 'flags-from', null));
    ({ base, session, caseId } = started);
  }
  try {
    const { rows, stepRows } = await measureAll(base, session, caseId, opts);
    const improved = await improvedRow(base, session);
    const where = started
      ? 'in-process BFF with stubbed services (BFF only)'
      : `BFF at ${new URL(base).host}`;
    const md = report(
      { date: new Date().toISOString().slice(0, 10), commit: gitHead(), where, ...opts },
      rows,
      stepRows,
      improved,
    );
    const out = option(argv, 'out', null);
    if (out) writeFileSync(out, `${md}\n`);
    process.stdout.write(`${md}\n`);
    process.stdout.write(`${statusLine(rows)}\n`);
  } finally {
    if (started) await started.server.close();
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).catch((e) => {
    process.stderr.write(`gq06-measure: ${e.message}\n`);
    process.exit(1);
  });
}
