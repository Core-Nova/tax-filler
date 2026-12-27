import { useCallback } from 'react';
import type { RequiredDoc } from '../../../documents/types';
import type { LocalText } from '../../../interview/types';
import { type TypeBook, typeOf } from '../../documentTypes';

/** The name of a type: as the return calls it, else as the registry does; null when neither knows it. */
export type TypeNames = (docType: string) => LocalText | null;

export function useTypeNames(required: readonly RequiredDoc[], book: TypeBook | undefined) {
  return useCallback<TypeNames>(
    (docType) =>
      required.find((r) => r.docType === docType && docType !== 'other')?.title ??
      typeOf(book, docType)?.title ??
      null,
    [required, book],
  );
}
