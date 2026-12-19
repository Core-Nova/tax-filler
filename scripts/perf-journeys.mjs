// `pnpm perf:journeys [list|smoke]` (TP08). `list` (default) prints which main journeys the k6 scripts in perf/ cover and
// whether each step has a budget (perf/budgets.json) that a script enforces as a k6 threshold. `smoke` runs ONE virtual
// user of the anonymous prod-vm probe against LOAD_BASE_URL (default https://taxfiller.localhost, the local k3s) for 30 s:
// it needs no account and sends health, flags and the sign-in redirect only. Never point it at production.
// `--insecure` skips TLS verification: k6 on Windows does not read the local CA (deploy/k8s/local-ca.crt) from SSL_CERT_FILE.
import { mkdirSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { k6Command } from './load-k6.mjs';
import { thresholdsFor, validateBudgets } from '../perf/lib/budgets.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const SMOKE_BASE_URL = 'https://taxfiller.localhost';

/** The main journeys and their steps; each step names the budget groups (tag ep) that time it. */
export const STEPS = [
  { journey: 'taxpayer', step: 'register', groups: ['register'] },
  { journey: 'taxpayer', step: 'sign in', groups: ['signin'] },
  {
    journey: 'taxpayer',
    step: 'interview',
    groups: ['home', 'case-create', 'interview', 'answer'],
  },
  {
    journey: 'taxpayer',
    step: 'upload',
    groups: ['documents', 'upload-create', 'upload-put', 'upload-complete'],
  },
  { journey: 'taxpayer', step: 'review', groups: ['review'] },
  { journey: 'taxpayer', step: 'finish', groups: ['missing', 'prepare'] },
  { journey: 'firm member', step: 'sign in', groups: ['firm-signin'] },
  { journey: 'firm member', step: 'Today', groups: ['firm-today'] },
  { journey: 'firm member', step: 'client file', groups: ['firm-clients', 'firm-client-file'] },
  { journey: 'firm member', step: 'records', groups: ['firm-records'] },
  { journey: 'portal contact', step: 'sign in', groups: ['portal-signin'] },
  {
    journey: 'portal contact',
    step: 'home and requests',
    groups: ['portal-home', 'portal-requests'],
  },
  {
    journey: 'portal contact',
    step: 'upload requested document',
    groups: ['portal-upload-create', 'portal-upload-put', 'portal-upload-complete'],
  },
  { journey: 'portal contact', step: 'approve', groups: ['portal-approve'] },
];

/** The journey names a script passes to thresholdsFor, in file order. `prod-vm-${name}` expands to the scenario names. */
export function journeysOfScript(source, scenarioNames = ['anon', 'user', 'firm']) {
  const out = [];
  for (const m of source.matchAll(/thresholdsFor\(\s*BUDGETS\s*,\s*(['`])([^'`]+)\1/g)) {
    if (m[2].includes('${name}')) out.push(...scenarioNames.map((n) => m[2].replace('${name}', n)));
    else out.push(m[2]);
  }
  return out;
}

/** { script file -> journey names } for the k6 scripts directly under perf/. */
export function scriptJourneys(perfDir = join(root, 'perf')) {
  const out = {};
  for (const f of readdirSync(perfDir).filter((x) => x.endsWith('.js'))) {
    out[f] = journeysOfScript(readFileSync(join(perfDir, f), 'utf8'));
  }
  return out;
}

/** The groups a script enforces: the threshold keys of its journeys, as k6 would receive them. */
export function enforcedGroups(budgets, journeys) {
  const out = new Set();
  for (const j of journeys) {
    for (const key of Object.keys(thresholdsFor(budgets, j, false))) {
      const m = /^http_req_duration\{ep:([^}]+)\}$/.exec(key);
      if (m) out.add(m[1]);
    }
  }
  return out;
}

/** Problems between scripts and table: a script without budgets, a journey no script runs, a group no journey uses. */
export function problems(budgets, byScript) {
  validateBudgets(budgets);
  const found = [];
  const used = new Set();
  for (const [file, journeys] of Object.entries(byScript)) {
    if (!journeys.length) found.push(`${file} applies no budget (no thresholdsFor call)`);
    for (const j of journeys) {
      used.add(j);
      if (!budgets.journeys[j]) found.push(`${file}: journey ${j} has no entry in budgets.json`);
    }
  }
  for (const j of Object.keys(budgets.journeys)) {
    if (!used.has(j)) found.push(`journey ${j} in budgets.json is run by no script`);
  }
  const inJourney = new Set(Object.values(budgets.journeys).flatMap((j) => j.groups));
  for (const g of Object.keys(budgets.groups)) {
    if (!inJourney.has(g)) found.push(`group ${g} belongs to no journey`);
  }
  return found;
}

/** Rows { journey, step, groups, scripts, budgeted } for the table; a step is budgeted when every group has a budget and a script enforces it. */
export function coverage(budgets, byScript) {
  const enforcedBy = {};
  for (const [file, journeys] of Object.entries(byScript)) {
    for (const g of enforcedGroups(budgets, journeys)) (enforcedBy[g] ||= new Set()).add(file);
  }
  return STEPS.map((s) => {
    const scripts = new Set(s.groups.flatMap((g) => [...(enforcedBy[g] || [])]));
    const budgeted = s.groups.every((g) => budgets.groups[g] && enforcedBy[g]);
    return { ...s, scripts: [...scripts], budgeted };
  });
}

function list() {
  const budgets = JSON.parse(readFileSync(join(root, 'perf', 'budgets.json'), 'utf8'));
  const byScript = scriptJourneys();
  for (const r of coverage(budgets, byScript)) {
    const p95 = r.groups.map((g) => `${g} ${budgets.groups[g]?.p95 ?? '-'}`).join(', ');
    console.log(
      `${r.budgeted ? 'ok  ' : 'GAP '} ${r.journey} / ${r.step}: ${p95} ms p95 [${r.scripts.join(', ')}]`,
    );
  }
  const bad = problems(budgets, byScript);
  for (const p of bad) console.log(`PROBLEM ${p}`);
  return bad.length || coverage(budgets, byScript).some((r) => !r.budgeted) ? 1 : 0;
}

function smoke(env, args) {
  const opts = {
    profile: 'smoke',
    baseUrl: env.LOAD_BASE_URL || SMOKE_BASE_URL,
    scenarios: 'anon',
    insecure: args.includes('--insecure'),
  };
  mkdirSync(join(root, 'build', 'load'), { recursive: true });
  const cmd = k6Command(opts, join(root, 'build', 'load', 'journeys-smoke.json'), env);
  console.log(`k6 smoke, 1 VU, anonymous probe, ${opts.baseUrl}`);
  const r = spawnSync('k6', cmd.args, { stdio: 'inherit', env: { ...env, ...cmd.env } });
  return r.status ?? 1;
}

function main() {
  const mode = process.argv[2] || 'list';
  if (mode === 'list') process.exit(list());
  if (mode === 'smoke') process.exit(smoke(process.env, process.argv.slice(3)));
  console.error('usage: pnpm perf:journeys [list|smoke [--insecure]]');
  process.exit(2);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
