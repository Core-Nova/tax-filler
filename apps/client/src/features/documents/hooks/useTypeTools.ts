import { useState } from 'react';
import type { DocumentsResponse } from '../../../documents/types';
import { bookOf, useDocumentTypes, useOnlyKept } from '../../documentTypes';
import type { TypeRequest } from '../components/TypeFlow';
import { usePlacement } from './usePlacement';
import { useTypeNames } from './useTypeNames';

/** Before the list is read: one object, so the hooks that depend on it stay still. */
const NOTHING: DocumentsResponse = { required: [], documents: [] };

/** Everything the documents page needs about types (TX21): their names, what is only kept, the picker and the placing. */
export function useTypeTools({
  data,
  caseId,
  refresh,
  say,
}: {
  data: DocumentsResponse | null;
  caseId: { current: string | undefined };
  refresh: (silent?: boolean) => Promise<void>;
  say: (message: string) => void;
}) {
  const { required, documents } = data ?? NOTHING;
  const types = useDocumentTypes('person');
  const [request, setRequest] = useState<TypeRequest | null>(null);
  return {
    types,
    /** The registry is offered: "Other documents" with the picker. */
    typed: types.status !== 'off',
    names: useTypeNames(required, bookOf(types)),
    onlyKept: useOnlyKept(caseId.current, documents, required),
    place: usePlacement({ caseId, refresh, say }),
    request,
    setRequest,
  };
}

export type TypeTools = ReturnType<typeof useTypeTools>;
