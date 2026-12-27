import type { DocumentTypeInfo, FileData, RecordEnvelope } from '@taxfiller/api-types';
import { type TypeBook, typeOf } from '../../documentTypes';

type Sorting = NonNullable<FileData['sorting']>;

/** What a firm file is (TX21): the type a member chose, else the guess of the sorting rules. */
export interface FileType {
  type: DocumentTypeInfo | undefined;
  /** False: it is only the rules' guess. */
  chosen: boolean;
  /** The rules' guess and how sure they were, from 0 to 1. */
  guess: { docType: string; confidence?: number } | undefined;
  /** Health or criminal data: document-service opens it only on purpose. */
  special: boolean;
  /** The file waits for a person to say what it is. */
  waiting: boolean;
}

const dataOf = (record: RecordEnvelope) => record.data as Partial<FileData>;

export function fileTypeOf(record: RecordEnvelope, book: TypeBook | undefined): FileType {
  const { docType, sorting, special } = dataOf(record);
  const guess = sorting?.docType
    ? {
        docType: sorting.docType,
        ...(sorting.confidence === undefined ? {} : { confidence: sorting.confidence }),
      }
    : undefined;
  return {
    type: typeOf(book, docType ?? guess?.docType),
    chosen: docType !== undefined,
    guess,
    special: special === true,
    waiting: record.status.key === 'to_sort',
  };
}

/** How a type is set on a file: a file the rules looked at is sorted (the service learns from it), another one edited. */
type SetTypeCall =
  | { via: 'sort'; body: { kind: string; docType: string } }
  | { via: 'edit'; body: { kind?: string; docType: string } };

function sortable(record: RecordEnvelope, sorting: Sorting | undefined): boolean {
  if (!sorting) return false;
  if (record.status.key === 'to_sort') return true;
  return record.status.key === 'received' && sorting.decidedBy === 'rules';
}

/** The folder stays when the type may lie in it; else the file goes to the usual folder of the type. */
export function setTypeCall(record: RecordEnvelope, type: DocumentTypeInfo): SetTypeCall {
  const { kind, sorting } = dataOf(record);
  const fits = kind !== undefined && (type.kinds as readonly string[]).includes(kind);
  const target = fits ? kind : (type.kinds[0] ?? 'other');
  if (sortable(record, sorting)) {
    return { via: 'sort', body: { kind: target, docType: type.docType } };
  }
  return { via: 'edit', body: { docType: type.docType, ...(fits ? {} : { kind: target }) } };
}

/** The values the rules read in the file, for the panel of a paper with special data; empty while they are withheld. */
export const readFields = (record: RecordEnvelope): [string, string][] =>
  Object.entries(dataOf(record).sorting?.fields ?? {});

/** The groups the files of a list belong to, in the registry's order; `count` files each. */
export function groupsInList(records: readonly RecordEnvelope[], book: TypeBook) {
  const groups = records.map((r) => fileTypeOf(r, book).type?.group);
  return book.groups
    .map((group) => ({ group, count: groups.filter((g) => g === group.key).length }))
    .filter((g) => g.count > 0);
}

/** The files of a group of types; every file while no group is chosen. */
export function inGroup(records: RecordEnvelope[], book: TypeBook | undefined, group: string) {
  if (!group || !book) return records;
  return records.filter((r) => fileTypeOf(r, book).type?.group === group);
}
