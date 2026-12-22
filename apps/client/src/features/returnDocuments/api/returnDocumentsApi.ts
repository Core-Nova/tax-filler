import { createContext, useContext, useMemo } from 'react';
import type { Api } from '../../../api/client';
import { useAuth } from '../../../providers';
import type { ReturnRequest } from '../model/returnDocuments';

/**
 * The return's document list and her moves on a line (AF58, `/api/portal/v1/return/documents` and
 * `/api/portal/v1/requests/{id}/items/{itemId}/...`). The moves carry the request's `version` as If-Match. Tests pass a
 * fake through [ReturnDocumentsApiContext].
 */
export interface ReturnDocumentsApi {
  list(client?: string): Promise<{ items: ReturnRequest[] }>;
  dontHave(
    requestId: string,
    itemId: string,
    version: number,
    note?: string,
  ): Promise<ReturnRequest>;
  later(requestId: string, itemId: string, version: number, until: string): Promise<ReturnRequest>;
  reopen(requestId: string, itemId: string, version: number): Promise<ReturnRequest>;
  ask(requestId: string, itemId: string, body: string): Promise<void>;
}

const ONCE = { retries: 0 } as const;

export class HttpReturnDocumentsApi implements ReturnDocumentsApi {
  constructor(private readonly api: Api) {}

  private line(requestId: string, itemId: string, move: string) {
    return `/api/portal/v1/requests/${encodeURIComponent(requestId)}/items/${encodeURIComponent(itemId)}/${move}`;
  }

  list(client?: string) {
    const query = client ? `?client=${encodeURIComponent(client)}` : '';
    return this.api.request<{ items: ReturnRequest[] }>(
      'GET',
      `/api/portal/v1/return/documents${query}`,
      undefined,
      ONCE,
    );
  }

  dontHave(requestId: string, itemId: string, version: number, note?: string) {
    return this.api.request<ReturnRequest>(
      'POST',
      this.line(requestId, itemId, 'dont-have'),
      note ? { note } : undefined,
      { ...ONCE, ifMatch: `"${String(version)}"` },
    );
  }

  later(requestId: string, itemId: string, version: number, until: string) {
    return this.api.request<ReturnRequest>(
      'POST',
      this.line(requestId, itemId, 'later'),
      { until },
      { ...ONCE, ifMatch: `"${String(version)}"` },
    );
  }

  reopen(requestId: string, itemId: string, version: number) {
    return this.api.request<ReturnRequest>(
      'POST',
      this.line(requestId, itemId, 'reopen'),
      undefined,
      { ...ONCE, ifMatch: `"${String(version)}"` },
    );
  }

  async ask(requestId: string, itemId: string, body: string) {
    await this.api.request<unknown>('POST', this.line(requestId, itemId, 'ask'), { body }, ONCE);
  }
}

export const ReturnDocumentsApiContext = createContext<ReturnDocumentsApi | null>(null);

export function useReturnDocumentsApi(): ReturnDocumentsApi {
  const given = useContext(ReturnDocumentsApiContext);
  const auth = useAuth();
  return useMemo(() => given ?? new HttpReturnDocumentsApi(auth.api), [given, auth.api]);
}
