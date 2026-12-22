import type { RecordEnvelope } from '@taxfiller/api-types';
import { useMemo } from 'react';
import type { Api } from '../../../api/client';
import { useAuth } from '../../../providers';
import type { PublicPage, PublicPageUpdate } from '../model/publicPage';

type Requester = Pick<Api, 'request'>;

/** The firm's public page settings and the individual proposal (AF56, AF62); tests pass a fake. */
export interface PublicPageSettingsApi {
  /** Rejects with 404 while the flag is off for the firm. */
  read(): Promise<PublicPage>;
  /** Replaces the page; `version` 0 (no page yet) sends no If-Match. */
  save(body: PublicPageUpdate, version: number): Promise<PublicPage>;
  /** Drafts the fee proposal from the page's services for a person who came through it. */
  individualProposal(clientId: string, year: number): Promise<RecordEnvelope>;
}

const PAGE = '/api/firm/v1/settings/public-page';

export class HttpPublicPageSettingsApi implements PublicPageSettingsApi {
  constructor(private readonly api: Requester) {}

  read() {
    return this.api.request<PublicPage>('GET', PAGE, undefined, { retries: 0 });
  }

  save(body: PublicPageUpdate, version: number) {
    return this.api.request<PublicPage>('PUT', PAGE, body, {
      retries: 0,
      ...(version > 0 ? { ifMatch: `"${String(version)}"` } : {}),
    });
  }

  individualProposal(clientId: string, year: number) {
    return this.api.request<RecordEnvelope>(
      'POST',
      `/api/firm/v1/clients/${encodeURIComponent(clientId)}/individual-proposal`,
      { year },
      { retries: 0 },
    );
  }
}

export function usePublicPageSettingsApi(): PublicPageSettingsApi {
  const { api } = useAuth();
  return useMemo(() => new HttpPublicPageSettingsApi(api), [api]);
}
