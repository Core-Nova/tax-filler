import type { RecordEnvelope } from '@taxfiller/api-types';
import { type AbsenceRow, awayNow } from './team';

/** A colleague the signed-in member covers today (AF05): who, until when, and the account id the work is routed by. */
export interface CoveringRow {
  /** The absent colleague's membership id (what absences name). */
  membershipId: string;
  /** Their account id (token `sub`): the `coveredFor` filter of jobs, tasks and inbox items. */
  accountId: string;
  name: string;
  /** The last day of the absence (`YYYY-MM-DD`). */
  until: string;
}

interface MemberData {
  userId?: string;
  displayName?: string;
  name?: string;
}

/** The record types that carry `data.coveredFor`, in the order the covering screen lists them. */
export const COVERED_TYPES = ['tasks', 'jobs', 'triage-items'] as const;
export type CoveredType = (typeof COVERED_TYPES)[number];

/**
 * The colleagues away today whose absence names the signed-in member as cover. `myAccountId` is `me.memberId` (the
 * account id); absences name memberships, so the member's own membership is found through `data.userId`. A colleague
 * whose account id is unknown is left out, since their routed work cannot be listed. Soonest return first.
 */
export function coveringRows(
  members: RecordEnvelope[],
  absences: AbsenceRow[],
  myAccountId: string,
  today: string,
  fallback: (n: number) => string,
): CoveringRow[] {
  const mine = members.find((m) => (m.data as MemberData).userId === myAccountId);
  if (!mine) return [];
  const rows: CoveringRow[] = [];
  members.forEach((member, index) => {
    if (member.id === mine.id) return;
    const away = awayNow(absences, member.id, today);
    const data = member.data as MemberData;
    if (!away || away.coverId !== mine.id || !data.userId) return;
    rows.push({
      membershipId: member.id,
      accountId: data.userId,
      name: data.displayName ?? data.name ?? fallback(index + 1),
      until: away.endsOn,
    });
  });
  return rows.sort((a, b) => a.until.localeCompare(b.until));
}

/** The page of the work routed to the member while covering for one colleague. */
export function coveringHref(accountId: string): string {
  return `/firm/covering?for=${encodeURIComponent(accountId)}`;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The `for` parameter of the covering page when it is an account id; anything else is no colleague. */
export function coveredParam(value: string | string[] | undefined): string | undefined {
  const one = Array.isArray(value) ? value[0] : value;
  return one && UUID.test(one) ? one : undefined;
}
