import type { components } from '@taxfiller/api-types';

import { ApiError } from '../../../api/http';

export type Counts = Record<string, number>;
export type UsageDay = components['schemas']['UsageDaily']['days'][number];
export type FunnelStep = components['schemas']['UsageFunnel']['steps'][number];
export interface UsageQuery {
  from: string;
  to: string;
  taxYear?: number;
}

/** Every metric admin-service counts (contracts/events/usage.md), in report column order. */
export const METRICS: readonly { id: string; label: string }[] = [
  { id: 'signups', label: 'Sign-ups' },
  { id: 'verified', label: 'Verified accounts' },
  { id: 'cases_started', label: 'Returns started' },
  { id: 'first_answers', label: 'First answers' },
  { id: 'documents_started', label: 'Documents started' },
  { id: 'review_opened', label: 'Review opened' },
  { id: 'prepared', label: 'Prepared' },
  { id: 'scans_read', label: 'Scans read' },
  { id: 'scans_needs_review', label: 'Scans needing review' },
  { id: 'scans_failed', label: 'Scans failed' },
  { id: 'proposals_confirmed', label: 'Proposals confirmed' },
  { id: 'fields_confirmed', label: 'Fields confirmed' },
  { id: 'fields_corrected', label: 'Fields corrected' },
  { id: 'emails_sent', label: 'Emails sent' },
  { id: 'emails_failed', label: 'Emails failed' },
];

export const FUNNEL_LABELS: Record<string, string> = {
  signups: 'Sign-ups',
  verified: 'Verified',
  first_answers: 'First answers',
  documents_started: 'Documents started',
  review_opened: 'Review opened',
  prepared: 'Prepared',
};

export const MAX_RANGE_DAYS = 366;
const DAY_MS = 86_400_000;
const DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export function formatNumber(n: number): string {
  return n.toLocaleString('en-GB');
}

/** Calendar day (local time of the browser) as YYYY-MM-DD. */
export function isoDay(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

function dayMs(value: string): number {
  if (!DAY_PATTERN.test(value)) return Number.NaN;
  const ms = Date.parse(`${value}T00:00:00Z`);
  return Number.isFinite(ms) && new Date(ms).toISOString().startsWith(value) ? ms : Number.NaN;
}

/** The last 30 days including today. */
export function defaultRange(now: Date = new Date()): { from: string; to: string } {
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 29);
  return { from: isoDay(start), to: isoDay(now) };
}

/** Same rules as the BFF: both days valid, from <= to, at most 366 days; tax year optional, 2000..2100. */
export function validateRange(from: string, to: string, taxYear: string): string | null {
  const start = dayMs(from);
  const end = dayMs(to);
  if (Number.isNaN(start) || Number.isNaN(end)) return 'Enter both dates.';
  if (end < start) return 'The end date is before the start date.';
  if ((end - start) / DAY_MS >= MAX_RANGE_DAYS) {
    return `The range is at most ${MAX_RANGE_DAYS} days.`;
  }
  if (taxYear.trim() !== '') {
    const year = Number(taxYear);
    if (!Number.isInteger(year) || year < 2000 || year > 2100) {
      return 'The tax year must be between 2000 and 2100.';
    }
  }
  return null;
}

export function toQuery(from: string, to: string, taxYear: string): UsageQuery {
  return taxYear.trim() === '' ? { from, to } : { from, to, taxYear: Number(taxYear) };
}

export function sumDays(days: readonly UsageDay[]): Counts {
  const total: Counts = {};
  for (const day of days) {
    for (const [metric, n] of Object.entries(day.metrics)) total[metric] = (total[metric] ?? 0) + n;
  }
  return total;
}

export function hasActivity(counts: Counts): boolean {
  return Object.values(counts).some((n) => n > 0);
}

/** Percentage with one decimal, or a dash when the base is zero. */
export function percent(part: number, base: number): string {
  if (base <= 0) return '–';
  const value = Math.round((part / base) * 1000) / 10;
  return `${value.toLocaleString('en-GB', { maximumFractionDigits: 1 })}%`;
}

export interface FunnelRow {
  step: string;
  label: string;
  count: number;
  /** Width of the bar in percent of the first step. */
  width: number;
  /** Share of the previous step, empty for the first. */
  ofPrevious: string;
}

export function funnelRows(steps: readonly FunnelStep[]): FunnelRow[] {
  const first = steps[0]?.count ?? 0;
  return steps.map((s, i) => ({
    step: s.step,
    label: FUNNEL_LABELS[s.step] ?? s.step,
    count: s.count,
    width: first > 0 ? Math.min(100, Math.round((s.count / first) * 1000) / 10) : 0,
    ofPrevious: i === 0 ? '' : percent(s.count, steps[i - 1]?.count ?? 0),
  }));
}

export function monthRange(month: string): { from: string; to: string } | null {
  if (!/^\d{4}-\d{2}$/.test(month)) return null;
  const year = Number(month.slice(0, 4));
  const m = Number(month.slice(5, 7));
  if (m < 1 || m > 12) return null;
  const last = new Date(Date.UTC(year, m, 0)).getUTCDate();
  return { from: `${month}-01`, to: `${month}-${String(last).padStart(2, '0')}` };
}

/** Numbers only: `day` then one column per metric, a missing metric counts 0. */
export function buildCsv(days: readonly UsageDay[]): string {
  const header = ['day', ...METRICS.map((m) => m.id)].join(',');
  const rows = days.map((d) => [d.day, ...METRICS.map((m) => d.metrics[m.id] ?? 0)].join(','));
  return `${[header, ...rows].join('\n')}\n`;
}

const PROBLEMS: Record<string, string> = {
  missing_from: 'Enter the first day.',
  missing_to: 'Enter the last day.',
  invalid_date: 'One of the dates is not valid.',
  invalid_range: 'The end date is before the start date.',
  range_too_long: `The range is at most ${MAX_RANGE_DAYS} days.`,
  invalid_tax_year: 'The tax year must be between 2000 and 2100.',
};

export function usageProblemText(error: unknown): string {
  if (error instanceof ApiError) {
    const known = PROBLEMS[error.code];
    if (known) return known;
    if (error.status === 403) return 'Your role may not see usage numbers.';
    if (error.status === 429) return 'Too many requests. Wait a moment and try again.';
    return `The request failed (${error.code}).`;
  }
  return 'The admin service is not reachable.';
}
