import type { components } from '@taxfiller/api-types';

import { ApiError } from '../../../api/http';

/** One service on the System page, as `GET /api/admin/system/versions` lists it (contracts/openapi/bff.yaml). */
export type SystemVersions = components['schemas']['SystemVersions'];
export type ServiceVersion = SystemVersions['services'][number];

/** The values a service reports when it was built without version information. */
const UNSET = new Set(['', 'unknown']);

/** Built-at time for people: `2026-12-01 10:00 UTC`; the raw text when it is not a date (`unknown`). */
export function formatBuiltAt(value: string): string {
  if (UNSET.has(value)) return 'unknown';
  const time = Date.parse(value);
  if (Number.isNaN(time)) return value;
  return `${new Date(time).toISOString().slice(0, 16).replace('T', ' ')} UTC`;
}

/** At most 7 characters of a commit hash; `unknown` stays as it is. */
export function shortCommit(commit: string): string {
  return UNSET.has(commit) ? 'unknown' : commit.slice(0, 7);
}

export function driftCount(versions: SystemVersions): number {
  return versions.services.filter((s) => s.drift).length;
}

export interface FlagsSummaryCounts {
  total: number;
  on: number;
  off: number;
  overridden: number;
  stale: number;
}

/** Counts for the flags card: effective value true counts as on (a variant that is set counts as on too). */
export function flagsSummary(
  flags: readonly { flag: { removeBy: string; rule?: unknown }; effective: boolean | string }[],
  today: Date,
): FlagsSummaryCounts {
  const day = today.toISOString().slice(0, 10);
  const on = flags.filter((f) => f.effective !== false && f.effective !== '').length;
  return {
    total: flags.length,
    on,
    off: flags.length - on,
    overridden: flags.filter((f) => f.flag.rule != null).length,
    stale: flags.filter((f) => f.flag.removeBy < day).length,
  };
}

const PROBLEMS: Record<string, string> = {
  staff_role_required: 'Only the ADMIN role may see the system versions.',
};

export function systemProblemText(error: unknown): string {
  if (error instanceof ApiError) {
    return PROBLEMS[error.code] ?? `The request failed (${error.code}).`;
  }
  return 'The admin service is not reachable.';
}
