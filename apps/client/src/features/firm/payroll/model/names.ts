import type { Contract, ContractTerms, ListedPerson, PersonData } from './types';

type Named = Pick<PersonData, 'firstName' | 'middleName' | 'lastName'>;

export const fullName = ({ firstName, middleName, lastName }: Named): string =>
  [firstName, middleName, lastName].filter(Boolean).join(' ');

export const nameOf = (people: ListedPerson[], id: string): string => {
  const person = people.find((p) => p.id === id);
  return person ? fullName(person.data) : '';
};

/** The terms in force on a day: the last that began by then, else the first ones. */
export function termsOn(contract: Contract, day: string): ContractTerms | undefined {
  const terms = [...contract.data.terms].sort((a, b) => a.from.localeCompare(b.from));
  return terms.findLast((t) => t.from <= day) ?? terms[0];
}

/** Whether a contract is in force in a month (`YYYY-MM`). */
export const inMonth = ({ data }: Contract, month: string): boolean =>
  data.startedOn.slice(0, 7) <= month && (!data.endedOn || data.endedOn.slice(0, 7) >= month);
