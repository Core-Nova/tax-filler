/* global __ENV */
// Everything the script reads from the environment, in one place. No secret is stored: the test
// accounts are created by setup() through the public register route, with the e2e password.

export const BASE = (__ENV.LOAD_BASE_URL || 'http://localhost:8080').replace(/\/+$/, '');
export const MAILPIT = (__ENV.LOAD_MAILPIT_URL || 'http://localhost:8025').replace(/\/+$/, '');
export const PROFILE = __ENV.LOAD_PROFILE || 'smoke';
// Same throw-away password as packages/e2e (fixtures.ts); only ever used for accounts made by this run.
export const PASSWORD = __ENV.LOAD_PASSWORD || 'correct horse battery';
// Accounts made in setup(). The BFF allows 30 registrations per 5 minutes per address, so keep it under that.
export const POOL_SIZE = Number(__ENV.LOAD_POOL || 12);

/**
 * Ramp stages are a fraction of the journey rates, which are journeys started per second at the top of the
 * profile (see README "Model"). `peak` is the assumed end-of-March load scaled down to 1/10 for one developer machine;
 * `smoke` is a short low-rate check that the script and the stack work.
 */
const PROFILES = {
  smoke: {
    ramp: [
      { duration: '20s', fraction: 0.5 },
      { duration: '60s', fraction: 1 },
      { duration: '20s', fraction: 0 },
    ],
    // Journeys per second at the top of the ramp, by journey.
    rate: { signin: 0.4, questionnaire: 1, upload: 0.4, review: 0.4, finish: 0.2 },
    // Journeys per second of the firm's day and the portal journey (budgets.json, "journeys").
    other: { 'firm-day': 0.1, portal: 0.2 },
  },
  peak: {
    ramp: [
      { duration: '2m', fraction: 0.2 },
      { duration: '3m', fraction: 1 },
      { duration: '10m', fraction: 1 },
      { duration: '1m', fraction: 0 },
    ],
    rate: { signin: 0.1, questionnaire: 0.5, upload: 0.2, review: 0.2, finish: 0.1 },
    // A firm day is about 15 requests with think time, so 0.05 a second is a dozen accountants working at once.
    other: { 'firm-day': 0.05, portal: 0.1 },
  },
};

export function profile() {
  const p = PROFILES[PROFILE];
  if (!p) throw new Error(`LOAD_PROFILE must be one of ${Object.keys(PROFILES).join(', ')}`);
  return p;
}

/** Fails the run before the first request when a variable a script needs is missing. */
export function requireEnv(...names) {
  const missing = names.filter((n) => !__ENV[n]);
  if (missing.length)
    throw new Error(`${missing.join(', ')} required (see perf/README.md, "Hot paths")`);
}

/** Firm and portal accounts are made by the owner (a firm needs staff approval, so setup() cannot create one). */
export const FIRM_WRITES = (__ENV.LOAD_FIRM_WRITES || '1') !== '0';
