import { createContext, useContext, useMemo } from 'react';
import type { BffFirmApi } from '@taxfiller/api-types';
import type { Api } from '../../../api/client';
import { useAuth } from '../../../providers';

type Schemas = BffFirmApi.components['schemas'];

/** AF32: a proposal as the contact reads it, and the page of them. */
export type PortalProposal = Schemas['PortalProposal'];
export type PortalProposalPage = Schemas['PortalProposalPage'];

/** What the client types when accepting: the tick, the name as the signature and the hash of the text read. */
export interface AcceptBody {
  consent: boolean;
  signerName: string;
  contentHash: string;
}

/**
 * The portal's proposals (`/api/portal/v1/proposals`, flag `firm.proposals`): list, read (the first read marks it
 * viewed), accept online and decline with a reason. Tests pass a fake through [ProposalsApiContext].
 */
export interface ProposalsApi {
  list(client?: string): Promise<PortalProposalPage>;
  get(id: string): Promise<PortalProposal>;
  accept(id: string, body: AcceptBody): Promise<PortalProposal>;
  decline(id: string, reason: string): Promise<PortalProposal>;
}

const BASE = '/api/portal/v1/proposals';
const seg = encodeURIComponent;

export class HttpProposalsApi implements ProposalsApi {
  constructor(private readonly api: Api) {}

  list(client?: string) {
    const query = client ? `?client=${seg(client)}` : '';
    return this.api.request<PortalProposalPage>('GET', `${BASE}${query}`, undefined, {
      retries: 0,
    });
  }

  get(id: string) {
    return this.api.request<PortalProposal>('GET', `${BASE}/${seg(id)}`, undefined, { retries: 0 });
  }

  accept(id: string, body: AcceptBody) {
    return this.api.request<PortalProposal>('POST', `${BASE}/${seg(id)}/accept`, body);
  }

  decline(id: string, reason: string) {
    return this.api.request<PortalProposal>('POST', `${BASE}/${seg(id)}/decline`, { reason });
  }
}

/** A test puts its own API here; the screens otherwise use the app's request layer. */
export const ProposalsApiContext = createContext<ProposalsApi | null>(null);

export function useProposalsApi(): ProposalsApi {
  const given = useContext(ProposalsApiContext);
  const auth = useAuth();
  return useMemo(() => given ?? new HttpProposalsApi(auth.api), [given, auth.api]);
}
