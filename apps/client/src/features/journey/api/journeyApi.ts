import { createContext, useContext, useMemo } from 'react';
import type { Api } from '../../../api/client';
import { useAuth } from '../../../providers';
import type {
  NewsConsent,
  NewsDecision,
  PortalJourney,
  JourneyStep,
  PortalPoa,
  PoaCopy,
} from '../model/types';

export type { PortalJourney, JourneyStep, PortalPoa, PoaCopy, NewsConsent, NewsDecision };

/** What she gives when she approves a text: the tick, the name typed and the hash of the text shown. */
interface ApproveBody {
  consent: true;
  signerName: string;
  contentHash: string;
}

/** The journey, her powers of attorney and her news consent (`/api/portal/v1/...`, flag `portal.journey`). */
export interface JourneyApi {
  journey(client?: string): Promise<PortalJourney>;
  poas(client?: string): Promise<{ items: PortalPoa[] }>;
  approvePoa(id: string, body: ApproveBody): Promise<PortalPoa>;
  withdrawPoa(id: string): Promise<PortalPoa>;
  /** Her copy of the approved text, to save. */
  poaCopy(id: string): Promise<PoaCopy>;
  newsConsent(client?: string): Promise<NewsConsent>;
  decideNews(decision: NewsDecision, client?: string): Promise<NewsConsent>;
}

const BASE = '/api/portal/v1';
const READ = { retries: 0 } as const;
const seg = encodeURIComponent;
const query = (client?: string) => (client ? `?client=${encodeURIComponent(client)}` : '');

class HttpJourneyApi implements JourneyApi {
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

  approvePoa(id: string, body: ApproveBody) {
    return this.api.request<PortalPoa>('POST', `${BASE}/poas/${seg(id)}/approve`, body, READ);
  }

  withdrawPoa(id: string) {
    return this.api.request<PortalPoa>('POST', `${BASE}/poas/${seg(id)}/withdraw`, undefined, READ);
  }

  poaCopy(id: string) {
    return this.api.request<PoaCopy>('GET', `${BASE}/poas/${seg(id)}/copy`, undefined, READ);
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
