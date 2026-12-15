import type { DocumentRequestClient } from '../clients/documentRequests.js';
import type { Outcome } from '../models/finish.js';
import type { CreateDocumentRequest, DismissItem } from '../schemas/documentRequests.js';
import type { UpstreamResponse } from '../upstream.js';
import { attempt, passThrough } from './upstreamOutcome.js';

/** One item of one request of one case, as named in the path. */
export interface RequestItemRef {
  caseId: string;
  requestId: string;
  itemId: string;
}

/**
 * Document requests (N12): the accountant, acting for the client, asks for documents; the client lists them and says
 * "I don't have this". filing-service decides who may do what; the BFF checks the shape and relays the answer.
 */
export class DocumentRequestService {
  constructor(private filing: DocumentRequestClient) {}

  list(token: string, caseId: string): Promise<Outcome<unknown>> {
    return this.run(() => this.filing.list(token, caseId));
  }

  create(token: string, caseId: string, body: CreateDocumentRequest): Promise<Outcome<unknown>> {
    return this.run(() => this.filing.create(token, caseId, body));
  }

  dismiss(token: string, item: RequestItemRef, body: DismissItem): Promise<Outcome<unknown>> {
    return this.run(() => this.filing.dismiss(token, item, body));
  }

  cancel(token: string, caseId: string, requestId: string): Promise<Outcome<unknown>> {
    return this.run(() => this.filing.cancel(token, caseId, requestId));
  }

  private async run(call: () => Promise<UpstreamResponse>) {
    return passThrough(await attempt(call));
  }
}
