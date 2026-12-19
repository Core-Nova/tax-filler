// Pure helpers (no k6 import, so node --test can load them): the ramp profiles of perf/prod-vm.js (OP11).
// A profile is a list of stages { duration, target } for the `ramping-vus` executor, where `target` is virtual users at
// the top of the anonymous scenario; the other scenarios take a share of it (SHARE), never fewer than 1.

export const PROFILE_NAMES = ['smoke', 'load', 'stress'];
export const SCENARIO_NAMES = ['anon', 'user', 'firm'];

/** Share of the anonymous VU count that each scenario gets (signed-in work is heavier, so fewer VUs). */
export const SHARE = { anon: 1, user: 0.3, firm: 0.2 };

const PROFILES = {
  // One VU for 30 seconds: proves the script and the route, measures nothing about capacity.
  smoke: [{ duration: '30s', target: 1 }],
  // A normal busy period: ramp, hold, ramp down.
  load: [
    { duration: '2m', target: 20 },
    { duration: '5m', target: 20 },
    { duration: '1m', target: 0 },
  ],
  // Steps past the expected peak to find the first group that breaks; run by the owner only.
  stress: [
    { duration: '2m', target: 20 },
    { duration: '3m', target: 50 },
    { duration: '3m', target: 100 },
    { duration: '3m', target: 200 },
    { duration: '2m', target: 0 },
  ],
};

/** The stages of one scenario in one profile. Throws on an unknown name. */
export function stagesFor(profile, scenario) {
  const stages = PROFILES[profile];
  if (!stages) throw new Error(`profile must be one of ${PROFILE_NAMES.join(', ')}`);
  const share = SHARE[scenario];
  if (share === undefined) throw new Error(`scenario must be one of ${SCENARIO_NAMES.join(', ')}`);
  return stages.map((s) => ({
    duration: s.duration,
    target: s.target === 0 ? 0 : Math.max(1, Math.round(s.target * share)),
  }));
}

/** Scenario names from a comma list (default: the anonymous one only); unknown names throw. */
export function scenariosFrom(list) {
  const names = (list || 'anon')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  for (const n of names) {
    if (!SCENARIO_NAMES.includes(n)) {
      throw new Error(`unknown scenario ${n}; use ${SCENARIO_NAMES.join(', ')}`);
    }
  }
  return [...new Set(names)];
}
