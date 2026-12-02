import { ApiError } from '../../../api/http';

/** One service on the System page, as `GET /api/admin/system/versions` lists it (contracts/openapi/bff.yaml). */
export interface ServiceVersion {
  service: string;
  status: 'up' | 'unreachable';
  version: string;
  commit: string;
  builtAt: string;
  drift: boolean;
}

export interface SystemVersions {
  environment: string;
  drift: boolean;
  services: ServiceVersion[];
}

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

const PROBLEMS: Record<string, string> = {
  staff_role_required: 'Only the ADMIN role may see the system versions.',
};

export function systemProblemText(error: unknown): string {
  if (error instanceof ApiError) {
    return PROBLEMS[error.code] ?? `The request failed (${error.code}).`;
  }
  return 'The admin service is not reachable.';
}
