/**
 * A client's data export and its offboarding checklist (AF28, flag `firm.data_protection`, decided by the services).
 *
 * The export: document-service opens it (`client.offboard`, partners), then the BFF collects the client group's records
 * from practice, work, billing, conversation and accounting with the partner's own token (each list filtered by `client`, paged;
 * every read is the service's own decision and decision record, so the export shows in the access log of the client),
 * sends each service's answer as one part and asks for the build; document-service's worker zips the parts with the
 * client's files. All or nothing: a part that cannot be collected cancels the export (502 `export_incomplete`). Only
 * record lists that filter by client are read, so another client's records can never enter the file. The BFF keeps
 * nothing and logs ids and counts only.
 */
import type { FirmService } from '../models/records.js';
import type { UpstreamResponse } from '../upstream.js';
import { passCall, type RecordProxy } from './records.js';

export type ExportPart =
  'practice' | 'work' | 'billing' | 'conversation' | 'vat' | 'payroll' | 'books' | 'corporate';

/**
 * The record lists of each part; every one takes `?client=` (contracts/openapi/<service>.yaml). Accounting has a part per
 * module: together its entries of some years could pass the size of one part.
 */
export const EXPORT_PARTS: Record<ExportPart, { service: FirmService; types: readonly string[] }> =
  {
    practice: {
      service: 'practice',
      types: [
        'entities',
        'contacts',
        'facts',
        'assignments',
        'engagements',
        'proposals',
        'poas',
        'intake-forms',
        'portal-access',
        'related-people',
      ],
    },
    work: {
      service: 'work',
      types: [
        'jobs',
        'tasks',
        'deadlines',
        'requests',
        'meetings',
        'nra-letters',
        'approvals',
        'registrations',
      ],
    },
    billing: { service: 'billing', types: ['invoices', 'payments', 'extra-work'] },
    conversation: {
      service: 'conversation',
      types: ['threads', 'messages', 'mail', 'triage-items'],
    },
    vat: { service: 'accounting', types: ['accounting-profiles', 'vat/periods', 'vat/entries'] },
    payroll: {
      service: 'accounting',
      types: [
        'payroll/people',
        'payroll/contracts',
        'payroll/absences',
        'payroll/civil-payments',
        'payroll/runs',
      ],
    },
    books: {
      service: 'accounting',
      types: [
        'books/accounts',
        'books/entries',
        'books/bank-movements',
        'books/assets',
        'books/months',
        'books/years',
      ],
    },
    corporate: { service: 'accounting', types: ['corporate/years'] },
  };

const PAGE_SIZE = 100;
/** At most this many pages of one list (10 000 records); more fails the export (`export_too_large`). */
const MAX_PAGES = 100;

/** Why a part could not be collected. */
export class PartFailure extends Error {
  constructor(
    readonly part: ExportPart,
    readonly code: 'upstream' | 'too_large',
  ) {
    super(`${part}: ${code}`);
  }
}

interface Page {
  items: unknown[];
  nextCursor: string | null;
}

function pageOf(body: unknown): Page | undefined {
  const page = body as { items?: unknown; nextCursor?: unknown } | undefined;
  if (!page || !Array.isArray(page.items)) return undefined;
  return {
    items: page.items,
    nextCursor: typeof page.nextCursor === 'string' ? page.nextCursor : null,
  };
}

/** The name of a list inside its part: `vat/entries` is `entries` of `vat`. */
const nameOf = (type: string): string => type.slice(type.lastIndexOf('/') + 1);

function listPath(type: string, clientId: string, cursor: string | null): string {
  const params = new URLSearchParams({ client: clientId, limit: String(PAGE_SIZE) });
  if (cursor) params.set('cursor', cursor);
  return `/v1/${type}?${params.toString()}`;
}

/** The collector for one partner's token. */
export class ClientExportCollector {
  constructor(
    private readonly records: RecordProxy,
    private readonly token: string,
  ) {}

  private call(
    service: FirmService,
    method: 'GET' | 'POST' | 'PUT' | 'DELETE',
    path: string,
    body?: unknown,
  ) {
    return passCall(this.records, service, this.token, {
      method,
      path,
      headers: {},
      ...(body === undefined ? {} : { body }),
    });
  }

  /** Every record of one list; null when the list is not there (its module is off: 404). */
  async list(part: ExportPart, type: string, clientId: string): Promise<unknown[] | null> {
    const items: unknown[] = [];
    let cursor: string | null = null;
    for (let n = 0; n < MAX_PAGES; n++) {
      const res = await this.call(
        EXPORT_PARTS[part].service,
        'GET',
        listPath(type, clientId, cursor),
      );
      if (res.status === 404 && n === 0) return null;
      const page = res.status === 200 ? pageOf(res.body) : undefined;
      if (!page) throw new PartFailure(part, 'upstream');
      items.push(...page.items);
      cursor = page.nextCursor;
      if (!cursor) return items;
    }
    throw new PartFailure(part, 'too_large');
  }

  /** One service's records of the client: `{<type>: {items}}`, the client group itself in practice's part. */
  async part(part: ExportPart, clientId: string): Promise<Record<string, unknown>> {
    const out: Record<string, unknown> = {};
    const unavailable: string[] = [];
    if (part === 'practice') {
      const res = await this.call('practice', 'GET', `/v1/clients/${encodeURIComponent(clientId)}`);
      if (res.status !== 200) throw new PartFailure(part, 'upstream');
      out.clients = { items: [res.body] };
    }
    for (const type of EXPORT_PARTS[part].types) {
      const items = await this.list(part, type, clientId);
      if (items === null) unavailable.push(nameOf(type));
      else out[nameOf(type)] = { items };
    }
    out.unavailable = unavailable;
    return out;
  }

  open(clientId: string, purpose: string): Promise<UpstreamResponse> {
    return this.call('document', 'POST', '/v1/client-exports', { clientId, purpose });
  }

  async send(exportId: string, part: ExportPart, body: Record<string, unknown>): Promise<void> {
    const path = `/v1/client-exports/${encodeURIComponent(exportId)}/parts/${part}`;
    const res = await this.call('document', 'PUT', path, body);
    if (res.status !== 204) throw new PartFailure(part, 'upstream');
  }

  build(exportId: string): Promise<UpstreamResponse> {
    return this.call(
      'document',
      'POST',
      `/v1/client-exports/${encodeURIComponent(exportId)}/build`,
    );
  }

  /** Gives the export up; a failure here is left to document-service's timeout. */
  async cancel(exportId: string): Promise<void> {
    await this.call(
      'document',
      'DELETE',
      `/v1/client-exports/${encodeURIComponent(exportId)}`,
    ).catch(() => undefined);
  }
}

/** What an export run ended with: the build's answer, or the parts that failed. */
export type ExportOutcome =
  | { kind: 'answer'; res: UpstreamResponse }
  | { kind: 'incomplete'; parts: ExportPart[]; tooLarge: boolean };

/** Collects every part one after another (one service at a time keeps the load small) and builds. */
export async function runClientExport(
  collector: ClientExportCollector,
  clientId: string,
  purpose: string,
): Promise<ExportOutcome> {
  const opened = await collector.open(clientId, purpose);
  const exportId = (opened.body as { id?: string } | undefined)?.id;
  if (opened.status !== 201 || !exportId) return { kind: 'answer', res: opened };
  const failed: PartFailure[] = [];
  for (const part of Object.keys(EXPORT_PARTS) as ExportPart[]) {
    try {
      await collector.send(exportId, part, await collector.part(part, clientId));
    } catch (e) {
      failed.push(e instanceof PartFailure ? e : new PartFailure(part, 'upstream'));
    }
  }
  if (failed.length > 0) {
    await collector.cancel(exportId);
    const tooLarge = failed.some((f) => f.code === 'too_large');
    return { kind: 'incomplete', parts: failed.map((f) => f.part), tooLarge };
  }
  return { kind: 'answer', res: await collector.build(exportId) };
}
