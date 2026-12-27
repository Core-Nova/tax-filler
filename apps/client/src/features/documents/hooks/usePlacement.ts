import { useCallback } from 'react';
import { useAuth } from '../../../providers';
import { placeDocument } from '../../documentTypes';

/** Files a document of the return under a type, then says so; rejects with the server's reason. */
export type Place = (documentId: string, docType: string, message: string) => Promise<void>;

export function usePlacement({
  caseId,
  refresh,
  say,
}: {
  caseId: { current: string | undefined };
  refresh: (silent?: boolean) => Promise<void>;
  /** Shows and reads out what was done. */
  say: (message: string) => void;
}): Place {
  const { api } = useAuth();
  return useCallback(
    async (documentId, docType, message) => {
      await placeDocument(api, caseId.current ?? '', documentId, docType);
      say(message);
      await refresh(true);
    },
    [api, caseId, refresh, say],
  );
}
