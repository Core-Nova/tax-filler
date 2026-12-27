import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { errorCodeOf, hasStatus } from '../../../api/query/apiError';
import { useAuth } from '../../../providers';
import { useFlag } from '../../flags/useFlag';
import { type TypesAudience, documentTypesQuery } from '../api/documentTypeQueries';
import { type TypeBook, makeTypeBook } from '../model/typeBook';

/** `off`: the registry is not offered to this caller; the screens then work as they did without it. */
export type TypesState =
  | { status: 'off' | 'loading' }
  | { status: 'offline' | 'error'; retry: () => void }
  | { status: 'ready'; book: TypeBook };

/** The document types for a screen; nothing is asked while the flag `documents.type_registry` is off. */
export function useDocumentTypes(audience: TypesAudience): TypesState {
  const { api, state } = useAuth();
  const enabled = useFlag('documents.type_registry') && state.status === 'signedIn';
  const query = useQuery({ ...documentTypesQuery(api, audience), enabled });
  const { data, isError, error, refetch } = query;
  const book = useMemo(() => (data ? makeTypeBook(data) : undefined), [data]);
  if (!enabled) return { status: 'off' };
  if (book) return { status: 'ready', book };
  if (!isError) return { status: 'loading' };
  if (hasStatus(error, 404)) return { status: 'off' };
  return {
    status: errorCodeOf(error) === 'network' ? 'offline' : 'error',
    retry: () => void refetch(),
  };
}

export const bookOf = (state: TypesState): TypeBook | undefined =>
  state.status === 'ready' ? state.book : undefined;
