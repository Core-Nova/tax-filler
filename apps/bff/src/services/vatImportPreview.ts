import type { AccountingApi, TaxEngineApi } from '@taxfiller/api-types';
import type { RecordUpstream } from '../clients/records.js';
import type { UpstreamResponse } from '../upstream.js';
import type { ScreenOutcome } from './firmScreens.js';
import { fromCents, toCents } from './firmRail.js';
import { readPages } from './upstreamPages.js';
import { getCall, periodPath, readFilesCall, yearOf } from './vatCalls.js';
import { registrationIn } from './vatMonths.js';

type Accounting = AccountingApi.components['schemas'];
type Entry = Accounting['VatEntry'];
type Period = Accounting['VatPeriod'];
type Ledger = Accounting['VatLedgerKey'];
type Engine = TaxEngineApi.components['schemas'];
type FileRow = Engine['VatLedgerRow'];
type ReadFiles = Engine['VatReadResult'];
type Amounts = Record<string, string>;

const LEDGERS: readonly Ledger[] = ['sales', 'purchases'];
/** Entries of the entity compared with the package: 20 pages of 500; past it the answer says the comparison is partial. */
const ENTRY_PAGE = 500;
const MAX_ENTRY_PAGES = 20;
/** Rows shown of each ledger, those already in the ledgers first; the numbers count every row. */
const PREVIEW_ROWS = 200;

interface VatPreviewRow {
  number: number;
  documentType: string;
  documentNumber: string;
  documentDate: string | null;
  partnerId: string | null;
  partnerName: string | null;
  amounts: Amounts;
  /** The same partner, type and number is there already (or twice in the file): it would come in as a draft. */
  alreadyThere: boolean;
}

interface VatPreviewLedger {
  rowsInFile: number;
  alreadyThere: number;
  /** Sums of the month's ready entries now, and after the import (rows already there stay drafts and do not count). */
  now: { ready: number; totals: Amounts };
  after: { ready: number; totals: Amounts };
  rows: VatPreviewRow[];
}

export interface VatImportPreview {
  /** What the package says about itself; null when no file names it. */
  period: string | null;
  vatNumber: string | null;
  registrantName: string | null;
  currency: string;
  /** Why the import would be refused: `other_period`, `other_vat_number`, `not_vat_registered`; empty when it would be taken. */
  refusals: string[];
  sales: VatPreviewLedger;
  purchases: VatPreviewLedger;
  declaredCells: Amounts;
  findings: PreviewFinding[];
  /** False when the entity has more entries than were compared. */
  comparedAll: boolean;
}

interface PreviewFinding {
  code: string;
  severity: 'blocks_filing' | 'warning';
  ledger: Ledger | null;
  row: number | null;
  column: string | null;
  cell: string | null;
  file: string | null;
  text: Engine['LocalText'];
  legalRef: string | null;
}

const normalised = (text: string) => text.toUpperCase().replace(/[^\p{L}\p{N}]/gu, '');

interface Named {
  documentType: string;
  documentNumber: string;
  partnerId?: string | null;
  partnerName?: string | null;
}

/** One document as accounting-service tells twins apart: type, number without zeros in front, partner. Null: no number. */
function twinKey(ledger: Ledger, row: Named): string | null {
  const number = normalised(row.documentNumber);
  if (!number) return null;
  const bare = number.replace(/^0+/, '') || '0';
  const partner = normalised(row.partnerId ?? row.partnerName ?? '');
  return [ledger, row.documentType, bare, partner].join('|');
}

/** The sums of each column, in whole cents until the end. */
function totalsOf(rows: readonly { amounts: Amounts }[], start: Amounts = {}): Amounts {
  const sums = new Map(Object.entries(start).map(([column, sum]) => [column, toCents(sum) ?? 0n]));
  for (const { amounts } of rows) {
    for (const [column, amount] of Object.entries(amounts)) {
      sums.set(column, (sums.get(column) ?? 0n) + (toCents(amount) ?? 0n));
    }
  }
  return Object.fromEntries([...sums].map(([column, cents]) => [column, fromCents(cents)]));
}

function previewRow(row: FileRow, alreadyThere: boolean): VatPreviewRow {
  return {
    number: row.number,
    documentType: row.documentType,
    documentNumber: row.documentNumber,
    documentDate: row.documentDate,
    partnerId: row.partnerId ?? null,
    partnerName: row.partnerName ?? null,
    amounts: row.amounts,
    alreadyThere,
  };
}

/** How many times each document is there, in the ledgers and the file together. */
function usesOf(keys: (string | null)[]): Map<string, number> {
  const uses = new Map<string, number>();
  for (const key of keys) if (key) uses.set(key, (uses.get(key) ?? 0) + 1);
  return uses;
}

/** What one ledger of the month would become. */
function ledgerPreview(
  ledger: Ledger,
  file: FileRow[],
  entries: Entry[],
  periodId: string,
): VatPreviewLedger {
  const kept = entries.filter((e) => e.data.ledger === ledger && e.status.key !== 'excluded');
  const uses = usesOf([...kept.map((e) => e.data), ...file].map((row) => twinKey(ledger, row)));
  const rows = file.map((row) => previewRow(row, (uses.get(twinKey(ledger, row) ?? '') ?? 0) > 1));
  const twins = rows.filter((r) => r.alreadyThere);
  const fresh = rows.filter((r) => !r.alreadyThere);
  const ready = kept.filter((e) => e.data.periodId === periodId && e.status.key === 'ready');
  const now = totalsOf(ready.map((e) => e.data));
  return {
    rowsInFile: rows.length,
    alreadyThere: twins.length,
    now: { ready: ready.length, totals: now },
    after: { ready: ready.length + fresh.length, totals: totalsOf(fresh, now) },
    rows: [...twins, ...fresh].slice(0, PREVIEW_ROWS),
  };
}

const lower = (value: string) => value.toLowerCase();

function findingsOf(findings: Engine['VatFinding'][]): PreviewFinding[] {
  return findings.map((f) => ({
    code: f.code,
    severity: lower(f.severity) as PreviewFinding['severity'],
    ledger: f.ledger ? (lower(f.ledger) as Ledger) : null,
    row: f.row,
    column: f.column,
    cell: f.cell,
    file: f.file,
    text: f.text,
    legalRef: f.legalRef,
  }));
}

/** The refusals accounting-service would answer with, by its own rules (the month and the VAT number of the package). */
function refusalsOf(read: ReadFiles, period: string, vatNumber: string | undefined): string[] {
  const refusals: string[] = [];
  if (read.period !== period) refusals.push('other_period');
  if (vatNumber === undefined) refusals.push('not_vat_registered');
  else if (read.vatNumber !== null && read.vatNumber !== vatNumber)
    refusals.push('other_vat_number');
  return refusals;
}

const failed = (response: UpstreamResponse) => ({ ok: false as const, response });

/**
 * What an import of another program's files would change in a month (TX17). accounting-service has no dry run, so this
 * reads the package with tax-engine (stateless) and compares it with the entity's entries by the service's own rule of
 * what is the same document. Nothing is kept; the declarant's name in the package is dropped. The import itself decides.
 */
export class VatImportPreviewService {
  constructor(private readonly upstream: RecordUpstream) {}

  async preview(
    token: string,
    periodId: string,
    files: readonly { name: string; contentBase64: string }[],
  ): Promise<ScreenOutcome<VatImportPreview>> {
    const month = await this.upstream.call('accounting', token, getCall(periodPath(periodId)));
    if (month.status !== 200) return failed(month);
    const { entityId, period } = (month.body as Period).data;
    const [read, profile, entries] = await Promise.all([
      this.upstream.call('taxengine', token, readFilesCall(yearOf(period), files)),
      this.upstream.call(
        'accounting',
        token,
        getCall('/v1/accounting-profiles', { entity: entityId, status: 'active', limit: 1 }),
      ),
      readPages<Entry>(this.upstream, token, {
        service: 'accounting',
        path: '/v1/vat/entries',
        query: { entity: entityId, limit: ENTRY_PAGE },
        maxPages: MAX_ENTRY_PAGES,
      }),
    ]);
    if (read.status !== 200) return failed(read);
    if (profile.status !== 200) return failed(profile);
    if (!entries.ok) return entries;
    const owner = (profile.body as Accounting['AccountingProfilePage']).items[0];
    const vatNumber = owner ? registrationIn(owner, period)?.vatNumber : undefined;
    const value = compose(read.body as ReadFiles, { period, periodId, vatNumber }, entries.items);
    return { ok: true, value: { ...value, comparedAll: !entries.truncated } };
  }
}

function compose(
  read: ReadFiles,
  month: { period: string; periodId: string; vatNumber: string | undefined },
  entries: Entry[],
): Omit<VatImportPreview, 'comparedAll'> {
  const [sales, purchases] = LEDGERS.map((ledger) =>
    ledgerPreview(ledger, read[ledger], entries, month.periodId),
  ) as [VatPreviewLedger, VatPreviewLedger];
  return {
    period: read.period,
    vatNumber: read.vatNumber,
    registrantName: read.registrantName,
    currency: read.currency,
    refusals: refusalsOf(read, month.period, month.vatNumber),
    sales,
    purchases,
    declaredCells: read.declaredCells,
    findings: findingsOf(read.findings),
  };
}
