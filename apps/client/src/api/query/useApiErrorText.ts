import { useCallback } from 'react';
import { useI18n } from '../../providers';
import { errorMessageOf } from './apiError';

/** The person's text for whatever a call threw: the server's problem code through the error texts, else the generic one. */
export function useApiErrorText(): (error: unknown) => string {
  const { errorText } = useI18n();
  return useCallback((error: unknown) => errorMessageOf(errorText, error), [errorText]);
}
