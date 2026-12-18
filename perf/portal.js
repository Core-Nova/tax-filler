/* global open */
// k6 load test of the portal journey (TP08): a firm's client signs in, opens home, uploads a requested document
// and approves, through the BFF with a cookie session.
//   k6 run -e LOAD_PORTAL_EMAILS=... -e LOAD_PORTAL_PASSWORD=... perf/portal.js   (pnpm load:portal)
// Budgets: perf/budgets.json, journey "portal". Accounts of a synthetic test firm's clients: perf/README.md.
import { profile } from './lib/config.js';
import { accountsOrFail } from './lib/accounts.js';
import { thresholdsFor } from './lib/budgets.js';
import { portalJourney } from './lib/portalJourneys.js';

const BUDGETS = JSON.parse(open('./budgets.json'));

export const options = {
  setupTimeout: '1m',
  noCookiesReset: true,
  scenarios: {
    portal: {
      executor: 'ramping-arrival-rate',
      exec: 'portal',
      startRate: 0,
      timeUnit: '10s',
      preAllocatedVUs: 10,
      maxVUs: 30,
      stages: profile().ramp.map((s) => ({
        duration: s.duration,
        target: Math.round(profile().other.portal * 10 * s.fraction),
      })),
    },
  },
  thresholds: thresholdsFor(BUDGETS, 'portal'),
};

export function setup() {
  return { accounts: accountsOrFail('LOAD_PORTAL') };
}

export function portal(data) {
  portalJourney(data.accounts);
}
