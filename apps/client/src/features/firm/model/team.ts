import type { FirmMe, RecordAction, RecordEnvelope } from '@taxfiller/api-types';

/** The firm roles of the permission catalogue, in the order the invite form offers them. */
export const FIRM_ROLES = ['partner', 'accountant', 'assistant', 'reception', 'read-only'] as const;
export type FirmRole = (typeof FIRM_ROLES)[number];

/** Only a member who holds `firm.members.manage` sees the management actions; the server's actions still decide. */
export function canManageMembers(me: FirmMe): boolean {
  return me.permissions?.includes('firm.members.manage') ?? false;
}

interface MemberData {
  userId?: string;
  displayName?: string;
  name?: string;
  roles?: string[];
  team?: string | null;
  deactivatedAt?: string | null;
  handoverTo?: string | null;
}

interface AbsenceData {
  membershipId?: string;
  startsOn?: string;
  endsOn?: string;
  coverMembershipId?: string | null;
}

export interface MemberRow {
  /** The membership id: what absences, covers and handovers name. */
  id: string;
  name: string;
  roles: string[];
  team: string | undefined;
  active: boolean;
  statusLabel: string;
  tone: RecordEnvelope['status']['tone'];
  /** The last day of an absence that covers today. */
  awayUntil: string | undefined;
  /** The membership that covers the absence. */
  coverId: string | undefined;
  /** The server's actions for this member (deactivate, reactivate); empty without `firm.members.manage`. */
  actions: RecordAction[];
}

/** The member the absence is for, as a membership id, with its days and cover. */
export interface AbsenceRow {
  id: string;
  memberId: string;
  startsOn: string;
  endsOn: string;
  coverId: string | undefined;
  /** The server lists `delete` only when the caller may remove it. */
  removable: boolean;
  version: number;
}

/** The absence rows of a page of records, soonest first. */
export function absenceRows(absences: RecordEnvelope[]): AbsenceRow[] {
  return absences
    .map((record) => {
      const data = record.data as AbsenceData;
      return {
        id: record.id,
        memberId: data.membershipId ?? '',
        startsOn: data.startsOn ?? '',
        endsOn: data.endsOn ?? '',
        coverId: data.coverMembershipId ?? undefined,
        removable: record.actions.some((a) => a.kind === 'delete'),
        version: record.version,
      };
    })
    .sort((a, b) => a.startsOn.localeCompare(b.startsOn));
}

/** The absence that covers `today` for a member, if any. */
export function awayNow(
  rows: AbsenceRow[],
  memberId: string,
  today: string,
): AbsenceRow | undefined {
  return rows.find((a) => a.memberId === memberId && a.startsOn <= today && today <= a.endsOn);
}

/** The absences that have not ended yet. */
export function upcomingAbsences(rows: AbsenceRow[], today: string): AbsenceRow[] {
  return rows.filter((a) => a.endsOn >= today);
}

/** The members as rows: name, roles, status, and "away until" when an absence covers today. */
export function memberRows(
  members: RecordEnvelope[],
  absences: AbsenceRow[],
  today: string,
  fallback: (n: number) => string,
): MemberRow[] {
  return members.map((member, index) => {
    const data = member.data as MemberData;
    const away = awayNow(absences, member.id, today);
    return {
      id: member.id,
      name: data.displayName ?? data.name ?? fallback(index + 1),
      roles: data.roles ?? [],
      team: data.team ?? undefined,
      active: member.status.key === 'active',
      statusLabel: member.status.label ?? member.status.key,
      tone: member.status.tone,
      awayUntil: away?.endsOn,
      coverId: away?.coverId,
      actions: member.actions.filter((a) => a.kind === 'transition'),
    };
  });
}

/** The colleagues a deactivated member's work can be handed to: active, and not the member. */
export function handoverOptions(rows: MemberRow[], memberId: string): MemberRow[] {
  return rows.filter((m) => m.active && m.id !== memberId);
}

/**
 * The colleagues who may cover an absence: active and holding a role other than read-only, since a read-only member
 * cannot take over tasks or the inbox (identity-service answers 400 `cover_read_only`, AF05).
 */
export function coverOptions(rows: MemberRow[]): MemberRow[] {
  return rows.filter((m) => m.active && m.roles.some((r) => r !== 'read-only'));
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** What is wrong with an invitation, or null. */
export function inviteProblem(email: string, roles: string[]): 'email' | 'roles' | null {
  if (!EMAIL.test(email.trim())) return 'email';
  return roles.length === 0 ? 'roles' : null;
}

/** The request body of an invitation. */
export function inviteBody(email: string, roles: string[]) {
  return { email: email.trim(), roles: FIRM_ROLES.filter((r) => roles.includes(r)) };
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** What is wrong with an absence form, or null. */
export function absenceProblem(form: {
  memberId: string;
  startsOn: string;
  endsOn: string;
  coverId: string;
}): 'member' | 'dates' | 'cover' | null {
  if (form.memberId === '') return 'member';
  if (!DAY.test(form.startsOn) || !DAY.test(form.endsOn) || form.endsOn < form.startsOn) {
    return 'dates';
  }
  return form.coverId === form.memberId ? 'cover' : null;
}

/** The request body of an absence; the cover is left out when none is chosen. */
export function absenceBody(form: {
  memberId: string;
  startsOn: string;
  endsOn: string;
  coverId: string;
}) {
  return {
    membershipId: form.memberId,
    startsOn: form.startsOn,
    endsOn: form.endsOn,
    ...(form.coverId ? { coverMembershipId: form.coverId } : {}),
  };
}

/** The text key of a refused team call: the last partner, a read-only cover, an unknown handover, or the generic lines. */
export function teamProblemKey(problem: { status: number; code?: string | undefined }): string {
  if (problem.code === 'last_partner') return 'firm.team.lastPartner';
  if (problem.code === 'cover_read_only') return 'firm.team.absence.coverReadOnly';
  if (problem.status === 403) return 'firm.guard.forbidden';
  if (problem.status === 409) return 'firm.team.conflict';
  if (problem.status === 400 || problem.status === 422) return 'firm.team.invalid';
  return 'firm.guard.failed';
}
