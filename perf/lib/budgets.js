// Pure helpers (no k6 import, so node --test can load them): the budget table in perf/budgets.json becomes k6 thresholds.

const P = /^p(\d+)$/;

/** Throws when the table is malformed or a journey names a group that has no budget. Returns the table. */
export function validateBudgets(b) {
  if (!b || typeof b !== 'object' || !b.groups || !b.journeys) {
    throw new Error('budgets: "groups" and "journeys" are required');
  }
  for (const [name, g] of Object.entries(b.groups)) {
    if (!(g.p95 > 0)) throw new Error(`budgets: group ${name} needs p95 > 0`);
    if (g.p99 !== undefined && !(g.p99 >= g.p95)) {
      throw new Error(`budgets: group ${name} has p99 below p95`);
    }
    if (g.errors !== undefined && !(g.errors >= 0 && g.errors <= 1)) {
      throw new Error(`budgets: group ${name} has errors outside 0..1`);
    }
  }
  for (const [name, j] of Object.entries(b.journeys)) {
    for (const group of j.groups) {
      if (!b.groups[group]) throw new Error(`budgets: journey ${name} uses unknown group ${group}`);
    }
  }
  return b;
}

/** The k6 threshold expressions of one group: duration percentiles and the failed-request share. */
export function groupThresholds(group, budget) {
  const out = {};
  const duration = [];
  for (const key of Object.keys(budget).filter((k) => P.test(k))) {
    duration.push(`p(${P.exec(key)[1]})<${budget[key]}`);
  }
  out[`http_req_duration{ep:${group}}`] = duration;
  if (budget.errors !== undefined) out[`http_req_failed{ep:${group}}`] = [`rate<${budget.errors}`];
  return out;
}

/** All thresholds of one journey, plus the global ones (checks, no rate limiting) unless `withGlobal` is false. */
export function thresholdsFor(budgets, journey, withGlobal = true) {
  validateBudgets(budgets);
  const j = budgets.journeys[journey];
  if (!j) throw new Error(`budgets: no journey ${journey}`);
  let out = {};
  for (const group of j.groups) out = { ...out, ...groupThresholds(group, budgets.groups[group]) };
  if (withGlobal && budgets.global) {
    out.checks = [`rate>${budgets.global.checksOk}`];
    out.rate_limited = [`count==${budgets.global.rateLimited}`];
  }
  return out;
}
