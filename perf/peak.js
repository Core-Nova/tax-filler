// k6 load test modelled on the end-of-March peak (Q08). See perf/README.md.
//   pnpm load            smoke profile (about 2 minutes, low rate)
//   pnpm load:peak       the scaled peak profile (16 minutes)
import { profile, POOL_SIZE } from './lib/config.js';
import { registerAccount } from './lib/session.js';
import {
  questionnaireJourney,
  reviewJourney,
  signinJourney,
  uploadJourney,
} from './lib/journeys.js';

const EXEC = {
  signin: 'signin',
  questionnaire: 'questionnaire',
  upload: 'upload',
  review: 'review',
};

function scenario(name, rate, ramp) {
  // Targets are journeys per 10 seconds so that rates below one per second stay whole numbers.
  return {
    executor: 'ramping-arrival-rate',
    exec: EXEC[name],
    startRate: 0,
    timeUnit: '10s',
    preAllocatedVUs: 10,
    maxVUs: 30,
    stages: ramp.map((s) => ({ duration: s.duration, target: Math.round(rate * 10 * s.fraction) })),
  };
}

function scenarios() {
  const p = profile();
  const out = {};
  for (const name of Object.keys(p.rate)) out[name] = scenario(name, p.rate[name], p.ramp);
  return out;
}

// Targets from skills/design/testing/SKILL.md: p95 API < 400 ms excluding scan jobs. Sign-in runs a
// password hash and three redirects, so it gets a wider budget of its own (README, "Thresholds").
export const options = {
  setupTimeout: '5m',
  // A VU is one browser: it keeps its session cookie from one journey to the next.
  noCookiesReset: true,
  scenarios: scenarios(),
  thresholds: {
    'http_req_duration{ep:signin}': ['p(95)<1500'],
    'http_req_duration{ep:home}': ['p(95)<400'],
    'http_req_duration{ep:interview}': ['p(95)<400'],
    'http_req_duration{ep:answer}': ['p(95)<400'],
    'http_req_duration{ep:case-create}': ['p(95)<400'],
    'http_req_duration{ep:documents}': ['p(95)<400'],
    'http_req_duration{ep:upload-create}': ['p(95)<400'],
    'http_req_duration{ep:upload-put}': ['p(95)<400'],
    'http_req_duration{ep:upload-complete}': ['p(95)<400'],
    'http_req_duration{ep:review}': ['p(95)<400'],
    'http_req_failed{ep:signin}': ['rate<0.01'],
    'http_req_failed{ep:home}': ['rate<0.01'],
    'http_req_failed{ep:interview}': ['rate<0.01'],
    'http_req_failed{ep:answer}': ['rate<0.01'],
    'http_req_failed{ep:upload-create}': ['rate<0.01'],
    'http_req_failed{ep:upload-complete}': ['rate<0.01'],
    'http_req_failed{ep:review}': ['rate<0.01'],
    checks: ['rate>0.99'],
    // A 429 for a well-behaved signed-in user is a failure (testing skill, load profile).
    rate_limited: ['count==0'],
  },
};

export function setup() {
  const pool = [];
  for (let i = 0; i < POOL_SIZE; i += 1) {
    const email = registerAccount(i);
    if (email) pool.push(email);
  }
  if (pool.length === 0) throw new Error('no test account could be created: is the stack up?');
  return { pool };
}

export function signin(data) {
  signinJourney(data.pool);
}
export function questionnaire(data) {
  questionnaireJourney(data.pool);
}
export function upload(data) {
  uploadJourney(data.pool);
}
export function review(data) {
  reviewJourney(data.pool);
}
