/* global __ENV */
// Hot path (TP04h): the accountant's search box, GET /api/firm/v1/search?q=..., bearer token, through the gateway.
// Needs LOAD_BASE_URL and LOAD_ACCESS_TOKEN (an accountant of a synthetic test firm); LOAD_QUERIES is a comma list.
//   k6 run -e LOAD_BASE_URL=... -e LOAD_ACCESS_TOKEN=... perf/firm-search.js
import http from 'k6/http';
import { check } from 'k6';
import { BASE, requireEnv } from './lib/config.js';

export const options = {
  scenarios: {
    search: {
      executor: 'ramping-arrival-rate',
      startRate: 2,
      timeUnit: '1s',
      preAllocatedVUs: 20,
      stages: [
        { duration: '30s', target: 15 },
        { duration: '1m', target: 15 },
      ],
    },
  },
  thresholds: {
    http_req_failed: ['rate<0.01'],
    http_req_duration: ['p(95)<400', 'p(99)<1000'],
    checks: ['rate>0.99'],
  },
};

const queries = (__ENV.LOAD_QUERIES || 'ivan,acme,2025,invoice').split(',');

export function setup() {
  requireEnv('LOAD_ACCESS_TOKEN');
}

export default function () {
  const q = queries[Math.floor(Math.random() * queries.length)];
  const res = http.get(`${BASE}/api/firm/v1/search?q=${encodeURIComponent(q)}`, {
    headers: { Authorization: `Bearer ${__ENV.LOAD_ACCESS_TOKEN}` },
    tags: { ep: 'firm-search' },
  });
  check(res, { 'hits returned': (r) => r.status === 200 });
}
