import type { CaseTimeline, RestoreResponse, VersionComparison } from '@taxfiller/api-types';
import type { Api } from '../../../api/client';

const base = (caseId: string) => `/api/v1/cases/${encodeURIComponent(caseId)}`;

/** The case's timeline, oldest first (PV19): kinds, times, versions and roles, never a value. */
export function fetchHistory(api: Api, caseId: string): Promise<CaseTimeline> {
  return api.request<CaseTimeline>('GET', `${base(caseId)}/history`);
}

/** Answers and form rows of two versions side by side. */
export function compareVersions(
  api: Api,
  caseId: string,
  from: number,
  to: number,
): Promise<VersionComparison> {
  return api.request<VersionComparison>('GET', `${base(caseId)}/versions/${from}/compare/${to}`);
}

/** Applies the answers of [version] again as a new change; [current] is the case version on screen (If-Match). */
export function restoreVersion(
  api: Api,
  caseId: string,
  version: number,
  current: number,
): Promise<RestoreResponse> {
  return api.request<RestoreResponse>(
    'POST',
    `${base(caseId)}/restore`,
    { version },
    { ifMatch: `"${current}"` },
  );
}
