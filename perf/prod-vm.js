/* global __ENV, open */
// k6 load test of the prod-vm environment (OP11): anonymous probes, a registered user's questionnaire reads and a firm
// member's Today/records reads, with the ramp profile chosen by LOAD_PROFILE (smoke, load, stress). Run through
// `pnpm load:k6 <profile>` (scripts/load-k6.mjs); never in CI. Budgets: perf/budgets.json, journeys prod-vm-*.
// LOAD_SCENARIOS (comma list of anon, user, firm; default anon). `user` needs LOAD_MAILPIT_URL (the verification mail of
// the synthetic accounts, as peak.js); `firm` needs LOAD_FIRM_EMAILS, LOAD_FIRM_PASSWORD, LOAD_FIRM_TOTP_SECRETS.
import { BASE, POOL_SIZE, requireEnv } from './lib/config.js';
import { thresholdsFor } from './lib/budgets.js';
import { assertOwnedTarget } from './lib/guard.js';
import { accountsOrFail } from './lib/accounts.js';
import { registerAccount } from './lib/session.js';
import { answerFor } from './lib/api.js';
import { anonJourney, firmReadJourney, userJourney } from './lib/vmJourneys.js';
import { scenariosFrom, stagesFor } from './lib/vmProfiles.js';

const BUDGETS = JSON.parse(open('./budgets.json'));
const PROFILE = __ENV.LOAD_PROFILE || 'smoke';
const ENABLED = scenariosFrom(__ENV.LOAD_SCENARIOS);
const EXEC = { anon: 'anon', user: 'user', firm: 'firm' };

function scenarios() {
  const out = {};
  for (const name of ENABLED) {
    out[name] = {
      executor: 'ramping-vus',
      exec: EXEC[name],
      startVUs: 1,
      gracefulRampDown: '10s',
      stages: stagesFor(PROFILE, name),
    };
  }
  return out;
}

function thresholds() {
  let out = {};
  for (const name of ENABLED) {
    out = { ...out, ...thresholdsFor(BUDGETS, `prod-vm-${name}`, false) };
  }
  out.checks = [`rate>${BUDGETS.global.checksOk}`];
  // A 429 means the BFF's rate limits are in play; the run reports it as a failure so the owner can see where.
  out.rate_limited = [`count==${BUDGETS.global.rateLimited}`];
  return out;
}

export const options = {
  setupTimeout: '5m',
  noCookiesReset: true,
  scenarios: scenarios(),
  thresholds: thresholds(),
};

export function setup() {
  assertOwnedTarget(BASE, __ENV.LOAD_ALLOW_HOST);
  const data = {};
  if (ENABLED.includes('user')) {
    requireEnv('LOAD_MAILPIT_URL');
    data.pool = [];
    for (let i = 0; i < POOL_SIZE; i += 1) {
      const email = registerAccount(i);
      if (email) data.pool.push(email);
    }
    if (!data.pool.length) throw new Error('no synthetic account could be created');
  }
  if (ENABLED.includes('firm')) data.accounts = accountsOrFail('LOAD_FIRM');
  return data;
}

export function anon() {
  anonJourney();
}
export function user(data) {
  userJourney(data.pool, answerFor);
}
export function firm(data) {
  firmReadJourney(data.accounts);
}
