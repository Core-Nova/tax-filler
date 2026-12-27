import type { BirthGroup, IdentifierKind, Person, PersonCreate, PersonPatch } from './types';

export const BIRTH_GROUPS = ['AFTER_1959', 'BEFORE_1960'] as const satisfies BirthGroup[];
export const IDENTIFIER_KINDS = [
  'personal_number',
  'foreigner_number',
  'revenue_number',
] as const satisfies IdentifierKind[];
export const FACTS = ['reducedCapacity', 'pensioner', 'pensionByChoice'] as const;
type Fact = (typeof FACTS)[number];

/** A person as typed. The number is empty for a person who has one: it is never shown again, only replaced. */
export interface PersonDraft {
  firstName: string;
  middleName: string;
  lastName: string;
  birthGroup: BirthGroup | '';
  identifierKind: IdentifierKind;
  identifier: string;
  facts: Fact[];
  notes: string;
}

export type PersonProblem = 'firstName' | 'lastName' | 'birthGroup' | 'identifier';

export function personDraft(person: Person | null): PersonDraft {
  const data = person?.data;
  return {
    firstName: data?.firstName ?? '',
    middleName: data?.middleName ?? '',
    lastName: data?.lastName ?? '',
    birthGroup: data?.birthGroup ?? '',
    identifierKind: data?.identifierKind ?? 'personal_number',
    identifier: '',
    facts: FACTS.filter((name) => data?.[name]),
    notes: data?.notes ?? '',
  };
}

/** What is wrong with the form, the first field first. A person may be entered without a number; the month then says it. */
export function personProblem(draft: PersonDraft): PersonProblem | null {
  if (!draft.firstName.trim()) return 'firstName';
  if (!draft.lastName.trim()) return 'lastName';
  if (!draft.birthGroup) return 'birthGroup';
  const number = draft.identifier.trim();
  return number === '' || /^\d{10}$/.test(number) ? null : 'identifier';
}

/** The person as the form leaves it; the number goes only when one was typed, so an edit does not erase it. */
function bodyOf(draft: PersonDraft): PersonPatch {
  const number = draft.identifier.trim();
  return {
    firstName: draft.firstName.trim(),
    middleName: draft.middleName.trim() || null,
    lastName: draft.lastName.trim(),
    ...(draft.birthGroup ? { birthGroup: draft.birthGroup } : {}),
    ...(number ? { identifierKind: draft.identifierKind, identifier: number } : {}),
    reducedCapacity: draft.facts.includes('reducedCapacity'),
    pensioner: draft.facts.includes('pensioner'),
    pensionByChoice: draft.facts.includes('pensionByChoice'),
    notes: draft.notes.trim() || null,
  };
}

export const personPatch = bodyOf;

export const personCreate = (draft: PersonDraft, entityId: string): PersonCreate => ({
  ...bodyOf(draft),
  entityId,
  firstName: draft.firstName.trim(),
  lastName: draft.lastName.trim(),
  birthGroup: draft.birthGroup || 'AFTER_1959',
});
