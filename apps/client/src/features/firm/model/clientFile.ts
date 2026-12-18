import type { RecordEnvelope } from '@taxfiller/api-types';

/** The roles a contact may hold (practice-service `ContactRole`). */
export const CONTACT_ROLES = [
  'owner',
  'director',
  'manager',
  'accountant_contact',
  'payroll',
  'billing',
  'approver',
  'other',
] as const;

export interface ContactRole {
  entityId?: string;
  role: string;
}

/** The roles of a contact record; an entry without `entityId` is a role for the whole client group. */
export function rolesOf(contact: RecordEnvelope): ContactRole[] {
  const roles = (contact.data as { roles?: ContactRole[] }).roles;
  return Array.isArray(roles) ? roles.filter((r) => typeof r?.role === 'string') : [];
}

/** The same role list with one more role; a role already held for that entity is not added twice. */
export function withRole(roles: ContactRole[], role: string, entityId: string | undefined) {
  const next: ContactRole = entityId ? { role, entityId } : { role };
  const held = roles.some((r) => r.role === role && r.entityId === entityId);
  return held ? roles : [...roles, next];
}

/** The same role list without one role. */
export function withoutRole(roles: ContactRole[], index: number): ContactRole[] {
  return roles.filter((_, i) => i !== index);
}

/**
 * Whether a record of the client group belongs to the chosen company or person. Contacts match through a role for it
 * (or a role for the whole group); a record that names no company is the group's and stays in every filter. No
 * filter (`undefined`) keeps everything.
 */
export function inEntity(record: RecordEnvelope, entityId: string | undefined): boolean {
  if (!entityId) return true;
  const data = record.data as { entityId?: string | null; roles?: ContactRole[] };
  if (Array.isArray(data.roles)) {
    return (
      data.roles.length === 0 || data.roles.some((r) => !r.entityId || r.entityId === entityId)
    );
  }
  return !data.entityId || data.entityId === entityId;
}

/** The records of a section that pass the entity filter. */
export function filterByEntity(items: RecordEnvelope[], entityId: string | undefined) {
  return items.filter((item) => inEntity(item, entityId));
}

export interface AssignmentForm {
  leadId: string;
  backupId: string;
  teamIds: string[];
  restricted: boolean;
}

/** The form of an assignment record (lead, backup, team, restricted); an empty form for a client with none. */
export function assignmentForm(record: RecordEnvelope | undefined): AssignmentForm {
  const data = (record?.data ?? {}) as {
    leadId?: string;
    backupId?: string | null;
    teamIds?: string[];
    restricted?: boolean;
  };
  return {
    leadId: data.leadId ?? '',
    backupId: data.backupId ?? '',
    teamIds: data.teamIds ?? [],
    restricted: data.restricted ?? false,
  };
}

/** What is wrong with an assignment form, or null: a lead is needed, and the backup is another person. */
export function assignmentProblem(form: AssignmentForm): 'lead' | 'backup' | null {
  if (form.leadId === '') return 'lead';
  return form.backupId !== '' && form.backupId === form.leadId ? 'backup' : null;
}

/** The body of an assignment: the team is without the lead and the backup (they already work on the client). */
export function assignmentBody(clientId: string, form: AssignmentForm) {
  const teamIds = form.teamIds.filter((id) => id !== form.leadId && id !== form.backupId);
  return {
    clientId,
    leadId: form.leadId,
    ...(form.backupId ? { backupId: form.backupId } : {}),
    teamIds,
    restricted: form.restricted,
  };
}

/**
 * Who may be picked as lead, backup or team (AF04): the firm's active members, and the people already on the saved
 * assignment even when they left (shown with `left(name)`, so they can be removed). Practice-service refuses anyone
 * else (400 `not_member`).
 */
export function assignmentChoices(
  people: { id: string; name: string }[],
  inactive: ReadonlySet<string>,
  saved: AssignmentForm,
  left: (name: string) => string,
): { value: string; label: string }[] {
  const onIt = new Set([saved.leadId, saved.backupId, ...saved.teamIds].filter((id) => id !== ''));
  return people
    .filter((p) => !inactive.has(p.id) || onIt.has(p.id))
    .map((p) => ({ value: p.id, label: inactive.has(p.id) ? left(p.name) : p.name }));
}

/** The ids of members who left the firm (status `inactive`, identity `MemberData.deactivatedAt` set). */
export function inactiveMemberIds(members: RecordEnvelope[]): Set<string> {
  const ids = members
    .filter(
      (m) =>
        m.status?.key === 'inactive' ||
        Boolean((m.data as { deactivatedAt?: string | null }).deactivatedAt),
    )
    .map((m) => (m.data as { userId?: string }).userId ?? m.id);
  return new Set(ids);
}

/** The same ids with one added or removed. */
export function toggledId(ids: string[], id: string): string[] {
  return ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id];
}

/** The body of a pinned fact: the text, and the company it is about when one is chosen. */
export function factBody(clientId: string, text: string, entityId: string | undefined) {
  return { clientId, text: text.trim(), ...(entityId ? { entityId } : {}) };
}

export interface ContactForm {
  name: string;
  email: string;
  phone: string;
  role: string;
  entityId: string;
}

/** What is wrong with a contact form, or null. */
export function contactProblem(form: ContactForm): 'name' | 'email' | null {
  if (form.name.trim() === '') return 'name';
  return form.email.trim() !== '' && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(form.email.trim())
    ? 'email'
    : null;
}

/** The body of a new contact, with the one role chosen (for a company, or the whole group when none is chosen). */
export function contactBody(clientId: string, form: ContactForm, language: string) {
  return {
    clientId,
    name: form.name.trim(),
    ...(form.email.trim() ? { email: form.email.trim() } : {}),
    ...(form.phone.trim() ? { phone: form.phone.trim() } : {}),
    language,
    roles: [withRole([], form.role, form.entityId || undefined)[0]],
  };
}
