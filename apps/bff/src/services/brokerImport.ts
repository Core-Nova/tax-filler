import { isOk, up } from '../appShared.js';
import type { BrokerImportClient } from '../clients/brokerImport.js';
import type { FilingClient, UpstreamResponse } from '../upstream.js';

/** The case's tax year could not be read from filing-service's answer. */
export const NO_TAX_YEAR = 'no_tax_year';

/**
 * The broker CSV import (K19, flag `documents.broker_csv`): the case's tax year from filing-service, then the file to
 * document-service as it came; the template and the bulk confirmation passed on. Every answer is an upstream response
 * the route relays; a case whose year is missing is `NO_TAX_YEAR`.
 */
export class BrokerImportService {
  constructor(
    private filing: FilingClient,
    private client: BrokerImportClient,
  ) {}

  async importCsv(
    token: string,
    caseId: string,
    csv: Buffer,
  ): Promise<UpstreamResponse | typeof NO_TAX_YEAR> {
    const found = await up(this.filing.getCase(token, caseId));
    if (!isOk(found)) return found;
    const taxYear = (found.body as { taxYear?: unknown } | undefined)?.taxYear;
    if (typeof taxYear !== 'number') return NO_TAX_YEAR;
    return up(this.client.importCsv(token, caseId, taxYear, csv));
  }

  template(): Promise<UpstreamResponse> {
    return up(this.client.template());
  }

  confirmMany(
    token: string,
    caseId: string,
    documentIds: string[],
    ifMatch: string | undefined,
  ): Promise<UpstreamResponse> {
    return up(this.client.confirmMany(token, caseId, documentIds, ifMatch));
  }
}
