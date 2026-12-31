import { createContext, useContext, useMemo } from 'react';
import type { Api } from '../../../api/client';
import { useAuth } from '../../../providers';
import type { FeeLetter, FeeLetterPage } from '../../feeLetter';

import type {
  ConsumerBlock,
  ConsumerContractCopy,
  PortalProposal,
  PortalProposalPage,
} from '../model/proposalTypes';

export type { PortalProposal, PortalProposalPage };

/** What the client types when accepting: the tick, the name as the signature and the hash of the text read. */
export interface AcceptBody {
  consent: boolean;
  signerName: string;
  contentHash: string;
  /** V44, a private person: the information shown, and the two early-start statements (both or neither). */
  consumerInformationHash?: string;
  expressRequest?: { textVersion: string };
  withdrawalAcknowledgement?: { textVersion: string };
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
  /** V44: the confirmation of the contract, to read and keep. */
  contractCopy(id: string): Promise<ConsumerContractCopy>;
  /** V44: withdraws from the contract; the answer is the receipt. */
  withdraw(
    id: string,
    body: { statementVersion: string; consumerName: string },
  ): Promise<ConsumerBlock>;
  /** The sent fee-change letter of a proposal (`GET /proposals/{id}/fee-letter`); 404 when it has none. */
  feeLetter(id: string): Promise<FeeLetter>;
  /** The sent fee-change letters of a client group, newest first (`GET /fee-letters`). */
  feeLetters(client?: string): Promise<FeeLetterPage>;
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

  contractCopy(id: string) {
    return this.api.request<ConsumerContractCopy>('GET', `${BASE}/${seg(id)}/contract`, undefined, {
      retries: 0,
    });
  }

  withdraw(id: string, body: { statementVersion: string; consumerName: string }) {
    return this.api.request<ConsumerBlock>('POST', `${BASE}/${seg(id)}/withdrawal`, body);
  }

  feeLetter(id: string) {
    return this.api.request<FeeLetter>('GET', `${BASE}/${seg(id)}/fee-letter`, undefined, {
      retries: 0,
    });
  }

  feeLetters(client?: string) {
    const query = client ? `?client=${seg(client)}` : '';
    return this.api.request<FeeLetterPage>('GET', `/api/portal/v1/fee-letters${query}`, undefined, {
      retries: 0,
    });
  }
}

/** A test puts its own API here; the screens otherwise use the app's request layer. */
export const ProposalsApiContext = createContext<ProposalsApi | null>(null);

export function useProposalsApi(): ProposalsApi {
  const given = useContext(ProposalsApiContext);
  const auth = useAuth();
  return useMemo(() => given ?? new HttpProposalsApi(auth.api), [given, auth.api]);
}
