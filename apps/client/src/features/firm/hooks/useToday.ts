import type { FirmScreen } from '@taxfiller/api-types';
import { useCallback, useEffect, useRef } from 'react';
import { failureCode } from '../../../graphql/errors';
import { FirmTodayDocument } from '../../../graphql/generated';
import { useGraphqlQuery } from '../../../graphql/useGraphqlQuery';
import { screenFromGraphql } from '../model/todayGraphql';
import type { Load } from '../../../api/query/useLoad';

/**
 * The firm Today screen read through GraphQL (GQ04, flag `bff.graphql`), in the shape `useLoad` gives the REST read:
 * loading, error with the problem code, ready. Sections the BFF could not compose are in `screen.partial` as with REST;
 * a refused `firmToday` part is the error state with its code. A failed repeat keeps the screen already shown. The
 * labels follow the language, so a switch asks again.
 */
export function useToday(lang: string): { state: Load<FirmScreen>; reload: () => void } {
  const [result, execute] = useGraphqlQuery(FirmTodayDocument, false);
  const reload = useCallback(() => execute('network-only'), [execute]);
  const first = useRef(lang);
  useEffect(() => {
    if (first.current === lang) return;
    first.current = lang;
    reload();
  }, [lang, reload]);

  const screen = screenFromGraphql(result.data);
  if (screen) return { state: { status: 'ready', data: screen }, reload };
  if (result.data !== undefined || result.error) {
    return { state: { status: 'error', code: failureCode(result.error, 'firmToday') }, reload };
  }
  return { state: { status: 'loading' }, reload };
}
