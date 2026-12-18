/* global open */
// k6 load test of the firm journey (TP08): an accountant's day through the BFF with a cookie session.
//   k6 run -e LOAD_FIRM_EMAILS=... -e LOAD_FIRM_PASSWORD=... [-e LOAD_FIRM_TOTP_SECRETS=...] perf/firm-day.js   (pnpm load:firm)
// Budgets: perf/budgets.json, journey "firm-day". Accounts of a synthetic test firm: perf/README.md.
import { profile } from './lib/config.js';
import { accountsOrFail } from './lib/accounts.js';
import { thresholdsFor } from './lib/budgets.js';
import { firmDayJourney } from './lib/firmJourneys.js';

const BUDGETS = JSON.parse(open('./budgets.json'));

export const options = {
  setupTimeout: '1m',
  noCookiesReset: true,
  scenarios: {
    'firm-day': {
      executor: 'ramping-arrival-rate',
      exec: 'firmDay',
      startRate: 0,
      timeUnit: '10s',
      preAllocatedVUs: 10,
      maxVUs: 30,
      stages: profile().ramp.map((s) => ({
        duration: s.duration,
        target: Math.round(profile().other['firm-day'] * 10 * s.fraction),
      })),
    },
  },
  thresholds: thresholdsFor(BUDGETS, 'firm-day'),
};

export function setup() {
  return { accounts: accountsOrFail('LOAD_FIRM') };
}

export function firmDay(data) {
  firmDayJourney(data.accounts);
}
