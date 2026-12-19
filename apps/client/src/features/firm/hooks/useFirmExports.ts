import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useState } from 'react';
import { Linking } from 'react-native';
import { queryKeys } from '../../../api/query/keys';
import { STALE_MS } from '../../../api/query/queryClient';
import { useApiMutation } from '../../../api/query/useApiMutation';
import {
  type FirmExport,
  actionProblem,
  loadOutcome,
  pollInterval,
  shownExport,
} from '../model/firmExport';
import { safeLink } from '../model/offboarding';
import { useFirm } from './FirmProvider';

function stateOf(read: {
  isError: boolean;
  error: unknown;
  data: unknown;
}): 'loading' | 'ready' | 'hidden' | 'failed' {
  if (read.isError) return loadOutcome(read.error);
  return read.data ? 'ready' : 'loading';
}

/**
 * AF27: the firm-wide export of every client's files. The list is read again every few seconds while an export is
 * queued or running. A refused read (404 flag off, 403 not a partner) hides the card; a 409 on start is the running
 * export, which the list then shows.
 */
export function useFirmExports() {
  const { api } = useFirm();
  const client = useQueryClient();
  const [problem, setProblem] = useState<string | null>(null);
  const read = useQuery({
    queryKey: queryKeys.firmExport.list(),
    queryFn: () => api.firmExports(),
    staleTime: STALE_MS.live,
    retry: false,
    refetchInterval: (query) => pollInterval(query.state.data?.items),
  });
  const onFailed = useCallback(
    (error: unknown) => {
      const found = actionProblem(error);
      setProblem(found === 'running' ? null : found);
      void client.invalidateQueries({ queryKey: queryKeys.firmExport.list() });
    },
    [client],
  );
  const start = useApiMutation<FirmExport>({
    mutationFn: () => api.startFirmExport(),
    invalidates: [queryKeys.firmExport.list()],
    onError: onFailed,
  });
  const download = useApiMutation<boolean, string>({
    mutationFn: async (exportId) => {
      const link = await api.firmExportLink(exportId);
      if (!safeLink(link.url)) return false;
      await Linking.openURL(link.url);
      return true;
    },
    invalidates: [queryKeys.firmExport.list()],
    onError: onFailed,
  });
  const begin = useCallback(() => {
    setProblem(null);
    start.mutate();
  }, [start]);
  const fetchLink = useCallback(
    (exportId: string) => {
      setProblem(null);
      download.mutate(exportId);
    },
    [download],
  );
  return {
    state: stateOf(read),
    exported: shownExport(read.data?.items),
    starting: start.isPending,
    linking: download.isPending,
    problem,
    begin,
    download: fetchLink,
  };
}
