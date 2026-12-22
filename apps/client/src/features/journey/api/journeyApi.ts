import { createContext, useContext, useMemo } from 'react';
import type { BffFirmApi } from '@taxfiller/api-types';
import type { Api } from '../../../api/client';
import { useAuth } from '../../../providers';

type Schemas = BffFirmApi.components['schemas'];

export type PortalJourney = Schemas['PortalJourney'];
export type JourneyStep = Schemas['JourneyStep'];
export type PortalPoa = Schemas['PortalPoa'];
export type NewsConsent = Schemas['NewsConsent'];
export type NewsDecision = 'given' | 'withdrawn';

/** What she types when she signs a power of attorney: the tick, the name as the signature, the hash of the text read. */
export interface SignBody {
  consent: true;
  signerName: string;
  contentHash: string;
}

/** The journey, her powers of attorney and her news consent (`/api/portal/v1/...`, flag `portal.journey`). */
export interface JourneyApi {
  journey(client?: string): Promise<PortalJourney>;
  poas(client?: string): Promise<{ items: PortalPoa[] }>;
  signPoa(id: string, body: SignBody): Promise<PortalPoa>;
  newsConsent(client?: string): Promise<NewsConsent>;
  decideNews(decision: NewsDecision, client?: string): Promise<NewsConsent>;
}

const BASE = '/api/portal/v1';
const READ = { retries: 0 } as const;
const query = (client?: string) => (client ? `?client=${encodeURIComponent(client)}` : '');

export class HttpJourneyApi implements JourneyApi {
  constructor(private readonly api: Pick<Api, 'request'>) {}

  journey(client?: string) {
    return this.api.request<PortalJourney>(
      'GET',
      `${BASE}/journey${query(client)}`,
      undefined,
      READ,
    );
  }

  poas(client?: string) {
    return this.api.request<{ items: PortalPoa[] }>(
      'GET',
      `${BASE}/poas${query(client)}`,
      undefined,
      READ,
    );
  }

  signPoa(id: string, body: SignBody) {
    return this.api.request<PortalPoa>(
      'POST',
      `${BASE}/poas/${encodeURIComponent(id)}/sign`,
      body,
      {
        retries: 0,
      },
    );
  }

  newsConsent(client?: string) {
    return this.api.request<NewsConsent>(
      'GET',
      `${BASE}/news-consent${query(client)}`,
      undefined,
      READ,
    );
  }

  decideNews(decision: NewsDecision, client?: string) {
    return this.api.request<NewsConsent>(
      'PUT',
      `${BASE}/news-consent${query(client)}`,
      { decision },
      {
        retries: 0,
      },
    );
  }
}

/** A test puts its own API here; the screens otherwise use the app's request layer. */
export const JourneyApiContext = createContext<JourneyApi | null>(null);

export function useJourneyApi(): JourneyApi {
  const given = useContext(JourneyApiContext);
  const auth = useAuth();
  return useMemo(() => given ?? new HttpJourneyApi(auth.api), [given, auth.api]);
}
