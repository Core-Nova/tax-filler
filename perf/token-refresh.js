/* global __ENV, open */
// Hot path (TP04h): token refresh, POST /oauth2/token with the refresh_token grant, through the gateway's identity route.
// Needs LOAD_BASE_URL (the gateway, not the BFF), LOAD_CLIENT_ID and LOAD_REFRESH_TOKEN of a synthetic test account.
//   k6 run -e LOAD_BASE_URL=... -e LOAD_CLIENT_ID=... -e LOAD_REFRESH_TOKEN=... perf/token-refresh.js
import http from 'k6/http';
import { check } from 'k6';
import { BASE, requireEnv } from './lib/config.js';
import { thresholdsFor } from './lib/budgets.js';
import { assertOwnedTarget } from './lib/guard.js';

const BUDGETS = JSON.parse(open('./budgets.json'));

export const options = {
  scenarios: {
    refresh: {
      executor: 'constant-arrival-rate',
      rate: 5,
      timeUnit: '1s',
      duration: '1m',
      preAllocatedVUs: 10,
    },
  },
  // Time budgets: perf/budgets.json (journey "token-refresh"); nothing rate limited or failing at the edge.
  thresholds: { ...thresholdsFor(BUDGETS, 'token-refresh', false), checks: ['rate>0.99'] },
};

export function setup() {
  assertOwnedTarget(BASE, __ENV.LOAD_ALLOW_HOST);
  requireEnv('LOAD_CLIENT_ID', 'LOAD_REFRESH_TOKEN');
}

export default function () {
  const res = http.post(
    `${BASE}/oauth2/token`,
    {
      grant_type: 'refresh_token',
      refresh_token: __ENV.LOAD_REFRESH_TOKEN,
      client_id: __ENV.LOAD_CLIENT_ID,
    },
    { tags: { ep: 'token-refresh' } },
  );
  // A rotated token may be refused on reuse (400); the edge must never answer 429 or 5xx.
  check(res, { 'no 429 or 5xx': (r) => r.status !== 429 && r.status < 500 });
}
