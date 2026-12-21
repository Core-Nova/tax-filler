import { SECTION_LIMIT, type Section } from '../models/firm.js';
import type { ScreenPart } from './fanOut.js';

/**
 * Today's "my jobs" ordered by penalty risk (AF42). work-service computes the risk score of each deadline when it
 * reads it (`riskScore`, only with its flag `firm.penalty_risk`; from the pack's fine, never a number of ours). This
 * module reads the deadlines of the firm, gives each job the highest score among its deadlines and orders the jobs by
 * it, highest first. A job with no score (no deadline, a fine the pack does not know, the flag off) counts as 0 and
 * keeps its place after the scored ones, in the order work-service gave. Nothing here makes up an amount.
 */
export const JOB_RISK_SECTION = 'job-risk';

/** Deadlines read for the scores (work-service's page maximum); jobs further out keep their place. */
export const RISK_DEADLINE_LIMIT = 100;

/** Jobs read before the list is cut to what Today shows, so a job at risk is not lost behind ten quiet ones. */
export const JOBS_READ_LIMIT = 50;

type Row = Record<string, unknown>;
const isRow = (value: unknown): value is Row => typeof value === 'object' && value !== null;

/** The score as a comparable integer (4 decimals), or 0 when it is not a plain decimal string. */
function scoreOf(value: unknown): bigint {
  if (typeof value !== 'string' || !/^\d+(\.\d{1,4})?$/.test(value)) return 0n;
  const [whole = '0', frac = ''] = value.split('.');
  return BigInt(whole + frac.padEnd(4, '0'));
}

/** The score of a job row (its `id`), 0 when none is known. */
function rankOf(scores: Map<string, bigint>, row: unknown): bigint {
  const id = isRow(row) && typeof row.id === 'string' ? row.id : undefined;
  return (id === undefined ? undefined : scores.get(id)) ?? 0n;
}

/** Highest score first; equal scores keep the order the service gave. */
function byRisk(a: { score: bigint; index: number }, b: { score: bigint; index: number }): number {
  if (a.score === b.score) return a.index - b.index;
  return a.score > b.score ? -1 : 1;
}

/** The jobs of a `my-jobs` section ordered by [scores] and cut to what Today shows. */
function orderedJobs(section: Section, scores: Map<string, bigint>): Section {
  const items = (section.items ?? [])
    .map((row, index) => ({ row, index, score: rankOf(scores, row) }))
    .sort(byRisk)
    .slice(0, SECTION_LIMIT)
    .map((entry) => entry.row);
  return { ...section, items };
}

/** The deadlines part: the highest score per job id as one section, which `orderJobsByRisk` consumes and removes. */
export function jobRiskPart(): ScreenPart {
  return {
    sections: [JOB_RISK_SECTION],
    service: 'work',
    call: { path: `/v1/deadlines?limit=${String(RISK_DEADLINE_LIMIT)}` },
    build: (body) => {
      if (!isRow(body) || !Array.isArray(body.items)) return [];
      const best = new Map<string, bigint>();
      for (const item of body.items) {
        const data = isRow(item) && isRow(item.data) ? item.data : undefined;
        if (!data || typeof data.jobId !== 'string') continue;
        const score = scoreOf(data.riskScore);
        if (score > (best.get(data.jobId) ?? 0n)) best.set(data.jobId, score);
      }
      const items = [...best].map(([jobId, score]) => ({ jobId, score: score.toString() }));
      return [{ key: JOB_RISK_SECTION, count: items.length, items }];
    },
  };
}

/**
 * Orders the `my-jobs` section by the scores of the `job-risk` section (stable: equal scores keep their order), cuts it
 * to what Today shows and drops the helper section and its `partial` name (a missing score only leaves the order).
 */
export function orderJobsByRisk(sections: Section[], partial: string[]): [Section[], string[]] {
  const scores = new Map<string, bigint>();
  for (const row of sections.find((s) => s.key === JOB_RISK_SECTION)?.items ?? []) {
    if (isRow(row) && typeof row.jobId === 'string' && typeof row.score === 'string') {
      scores.set(row.jobId, BigInt(row.score));
    }
  }
  const ordered = sections
    .filter((s) => s.key !== JOB_RISK_SECTION)
    .map((s) => (s.key === 'my-jobs' ? orderedJobs(s, scores) : s));
  return [ordered, partial.filter((name) => name !== JOB_RISK_SECTION)];
}
