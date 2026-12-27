import type { AccountingApi } from '@taxfiller/api-types';
import type { RecordUpstream } from '../clients/records.js';
import type { Language, RecordCall } from '../models/records.js';
import { bookList, daysOf } from './bookCalls.js';
import type { ScreenOutcome } from './firmScreens.js';
import { withLabels } from './records.js';
import { readPages, type Pages } from './upstreamPages.js';
import { getCall, slowCall } from './vatCalls.js';

type Schemas = AccountingApi.components['schemas'];
type Account = Schemas['BookAccount'];
type Period = Schemas['BookPeriod'];
type View = Schemas['BookPeriodView'];
type Entry = Schemas['JournalEntry'];
type Movement = Schemas['BankMovement'];
type Status = Period['status'];

interface Caller {
  token: string;
  language: Language;
}

/** The chart of accounts of one company, read to its end. */
export interface BookChart {
  items: Account[];
  truncated: boolean;
}

/** A month another book of the company has for the same period: what its entries can be proposed from. */
interface SourceMonth {
  id: string;
  status: Status;
}

/** One company's month as the bookkeeping desk shows it. */
export interface BookDesk {
  entityId: string;
  period: string;
  /** Null: nobody opened the month. Entries can be posted all the same. */
  month: Period | null;
  /** What is missing before the month can be checked; null without a month or while it is closed. */
  checklist: View['checklist'] | null;
  balanced: boolean | null;
  vat: SourceMonth | null;
  /** False when the member may not see payroll (or the firm has none): then nothing says whether there is a month. */
  payrollVisible: boolean;
  payroll: SourceMonth | null;
  /** Drafts dated in the month; null when they could not be read now. */
  drafts: number | null;
  /** Bank movements of the month nobody dealt with in full; null when they could not be read now. */
  bankOpen: number | null;
}

interface BookFirmRow {
  entityId: string;
  clientId: string;
  /** Null when practice-service did not answer or does not show the entity. */
  entityName: string | null;
  /** The company has a chart of accounts here. */
  started: boolean;
  monthId: string | null;
  status: Status | null;
  checkedBy: string | null;
  drafts: number | null;
  bankOpen: number | null;
}

export interface BookFirmMonth {
  period: string;
  items: BookFirmRow[];
  /** There is more of something than was read, so a number or a row may be missing. */
  truncated: boolean;
}

/** Records of a list, or undefined when they could not be read: a count is then not shown, never guessed. */
type Counted<T> = { items: T[]; truncated: boolean } | undefined;

const byEntity = (records: Counted<{ data: { entityId: string } }>, entityId: string) =>
  records ? records.items.filter((r) => r.data.entityId === entityId).length : null;

/** The composed reads of the bookkeeping screens (TX29). accounting-service decides each of them; nothing is kept. */
export class BookMonthService {
  constructor(private readonly upstream: RecordUpstream) {}

  async chart(caller: Caller, entity: string): Promise<ScreenOutcome<BookChart>> {
    const read = await this.pages<Account>(caller.token, '/v1/books/accounts', { entity });
    if (!read.ok) return read;
    const items = read.items.map((a) => withLabels(a, 'book-accounts', caller.language) as Account);
    return { ok: true, value: { items, truncated: read.truncated } };
  }

  /** What the month of one company looks like and where its entries can come from. */
  async ofCompany(
    caller: Caller,
    entity: string,
    period: string,
  ): Promise<ScreenOutcome<BookDesk>> {
    const { token } = caller;
    const days = daysOf(period);
    const [months, vat, payroll, drafts, bank] = await Promise.all([
      this.months(token, '/v1/books/months', period, entity),
      this.sourceMonth(caller, 'vat/periods', 'vat-periods', { entity, period }),
      this.sourceMonth(caller, 'payroll/runs', 'vat-periods', { entity, period }),
      this.drafts(token, { entity, ...days }),
      this.openMovements(token, { entity, ...days }),
    ]);
    if (!months.ok) return months;
    const month = months.items.find((m) => m.data.period === period);
    const view = month ? await this.view(token, month.id) : undefined;
    return {
      ok: true,
      value: {
        entityId: entity,
        period,
        month: month ? (withLabels(month, 'book-periods', caller.language) as Period) : null,
        checklist: view && view.snapshotRevision === null ? view.checklist : null,
        balanced: view?.balance.balanced ?? null,
        vat: vat === 'hidden' ? null : vat,
        payrollVisible: payroll !== 'hidden',
        payroll: payroll === 'hidden' ? null : payroll,
        drafts: drafts?.items.length ?? null,
        bankOpen: bank?.items.length ?? null,
      },
    };
  }

  /** Every company with a profile and the state of its month, in a fixed number of lists whatever the number of clients. */
  async ofFirm(caller: Caller, period: string): Promise<ScreenOutcome<BookFirmMonth>> {
    const { token } = caller;
    const days = daysOf(period);
    const [profiles, charts, months, drafts, bank, names] = await Promise.all([
      this.pages<Schemas['AccountingProfile']>(token, '/v1/accounting-profiles', {
        status: 'active',
      }),
      // each chart has one account the result of the year goes to, so this finds every company with a chart
      this.pages<Account>(token, '/v1/books/accounts', { role: 'result' }),
      this.months(token, '/v1/books/months', period),
      this.drafts(token, days),
      this.openMovements(token, days),
      this.names(token),
    ]);
    if (!profiles.ok) return profiles;
    if (!charts.ok) return charts;
    if (!months.ok) return months;
    const started = new Set(charts.items.map((a) => a.data.entityId));
    const opened = new Map(
      months.items.filter((m) => m.data.period === period).map((m) => [m.data.entityId, m]),
    );
    const items = profiles.items.map(({ data }): BookFirmRow => {
      const found = opened.get(data.entityId);
      const month = found && (withLabels(found, 'book-periods', caller.language) as Period);
      return {
        entityId: data.entityId,
        clientId: data.clientId,
        entityName: names.get(data.entityId) || null,
        started: started.has(data.entityId),
        monthId: month?.id ?? null,
        status: month?.status ?? null,
        checkedBy: month?.data.checked?.by ?? null,
        drafts: byEntity(drafts, data.entityId),
        bankOpen: byEntity(bank, data.entityId),
      };
    });
    const truncated = [profiles, charts, months, drafts, bank].some((read) => read?.truncated);
    return { ok: true, value: { period, items, truncated } };
  }

  private pages<T>(token: string, path: string, query: Record<string, string> = {}) {
    return readPages<T>(this.upstream, token, bookList(path, query));
  }

  /** Months newest first, read no further than the first older one. */
  private months(token: string, path: string, period: string, entity?: string) {
    return readPages<Period>(
      this.upstream,
      token,
      bookList(path, entity ? { entity } : {}),
      (read) => read.some((m) => m.data.period < period),
    );
  }

  /** The VAT or the payroll month of a company; `hidden` when the member may not see that book or it did not answer. */
  private async sourceMonth(
    caller: Caller,
    path: string,
    copy: string,
    of: { entity: string; period: string },
  ): Promise<SourceMonth | null | 'hidden'> {
    const read = await this.months(caller.token, `/v1/${path}`, of.period, of.entity).catch(
      () => undefined,
    );
    if (!read?.ok) return 'hidden';
    const found = read.items.find((m) => m.data.period === of.period);
    if (!found) return null;
    const { id, status } = withLabels(found, copy, caller.language) as Period;
    return { id, status };
  }

  private drafts(token: string, query: Record<string, string>): Promise<Counted<Entry>> {
    return known(this.pages<Entry>(token, '/v1/books/entries', { status: 'draft', ...query }));
  }

  /** Movements that wait for a person: nothing accepted yet, or only a part. */
  private async openMovements(
    token: string,
    query: Record<string, string>,
  ): Promise<Counted<Movement>> {
    const path = '/v1/books/bank-movements';
    const [open, partly] = await Promise.all([
      known(this.pages<Movement>(token, path, { status: 'open', ...query })),
      known(this.pages<Movement>(token, path, { status: 'partly', ...query })),
    ]);
    if (!open || !partly) return undefined;
    return {
      items: [...open.items, ...partly.items],
      truncated: open.truncated || partly.truncated,
    };
  }

  private async view(token: string, id: string): Promise<View | undefined> {
    const call: RecordCall = slowCall(getCall(`/v1/books/months/${id}/view`));
    const res = await this.upstream.call('accounting', token, call).catch(() => undefined);
    return res?.status === 200 ? (res.body as View) : undefined;
  }

  /** Names of the companies by id; an empty map when practice-service does not answer (the screen shows a stand-in). */
  private async names(token: string): Promise<Map<string, string>> {
    const read = { ...bookList('/v1/entities'), service: 'practice' as const };
    const pages = await known(
      readPages<{ id: string; data: { name?: unknown } }>(this.upstream, token, read),
    );
    return new Map(
      (pages?.items ?? []).map((e) => [e.id, typeof e.data.name === 'string' ? e.data.name : '']),
    );
  }
}

async function known<T>(read: Promise<Pages<T>>): Promise<Counted<T>> {
  const pages = await read.catch(() => undefined);
  return pages?.ok ? { items: pages.items, truncated: pages.truncated } : undefined;
}
