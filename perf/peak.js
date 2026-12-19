/* global __ENV, open */
// k6 load test modelled on the end-of-March peak (Q08). See perf/README.md.
//   pnpm load            smoke profile (about 2 minutes, low rate)
//   pnpm load:peak       the scaled peak profile (16 minutes)
import { profile, POOL_SIZE, BASE } from './lib/config.js';
import { thresholdsFor } from './lib/budgets.js';
import { assertOwnedTarget } from './lib/guard.js';
import { registerAccount } from './lib/session.js';
import {
  finishJourney,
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
  finish: 'finish',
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

// Budgets are in perf/budgets.json (journey "peak"): p95 API < 400 ms (testing skill), sign-in wider, a 429 is a failure.
const BUDGETS = JSON.parse(open('./budgets.json'));

export const options = {
  setupTimeout: '5m',
  // A VU is one browser: it keeps its session cookie from one journey to the next.
  noCookiesReset: true,
  scenarios: scenarios(),
  thresholds: thresholdsFor(BUDGETS, 'peak'),
};

export function setup() {
  assertOwnedTarget(BASE, __ENV.LOAD_ALLOW_HOST);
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
export function finish(data) {
  finishJourney(data.pool);
}
