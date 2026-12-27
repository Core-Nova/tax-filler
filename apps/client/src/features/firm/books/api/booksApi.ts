import type { HistoryPage } from '@taxfiller/api-types';
import type {
  AccountLedger,
  AccountPatch,
  AssetBody,
  AssetCategories,
  AssetPlans,
  BankMovement,
  BookAccount,
  BookChart,
  BookDesk,
  BookPeriod,
  EntryBody,
  EntryFilter,
  FirmMonth,
  FixedAsset,
  JournalEntry,
  MatchItem,
  MovementStatus,
  MovementView,
  OpenItems,
  Page,
  PeriodKind,
  PeriodView,
  PostingRule,
  PostingRuleChange,
  ProposalRequest,
  ProposalResult,
  StatementTaken,
  Suggestion,
  TrialBalance,
  YearFigures,
} from '../model/types';
import { type Caller, MERGE_PATCH, type Requester, seg, tag } from '../../accounting/api/requests';
import { queryOf, read, write } from './requests';

const PAGE = '50';
const BOOKS = '/books';

type RecordPath = 'accounts' | 'entries' | 'bank-movements' | 'assets' | PeriodKind;
const pathOf = (kind: RecordPath, id: string) => `${BOOKS}/${kind}/${seg(id)}`;

/** The calls every record of the books has: read, change, move, delete and its history. */
function recordCalls(via: Caller) {
  return {
    history: (kind: RecordPath, id: string) =>
      read<HistoryPage>(via, `${pathOf(kind, id)}/history`),
    move: <T>(
      kind: RecordPath,
      { id, version }: { id: string; version: number },
      to: string,
      input: Record<string, string> = {},
    ) => write<T>(via, ['POST', `${pathOf(kind, id)}/transitions`], { to, input }, tag(version)),
    edit: <T>(
      kind: RecordPath,
      { id, version }: { id: string; version: number },
      patch: Record<string, unknown>,
    ) =>
      write<T>(via, ['PATCH', pathOf(kind, id)], patch, {
        ...tag(version),
        contentType: MERGE_PATCH,
      }),
    drop: (kind: RecordPath, { id, version }: { id: string; version: number }) =>
      write<undefined>(via, ['DELETE', pathOf(kind, id)], undefined, tag(version)),
  };
}

function accountCalls(via: Caller) {
  return {
    chart: (entityId: string) =>
      read<BookChart>(via, `${BOOKS}/chart${queryOf({ entity: entityId })}`),
    startChart: (entityId: string) =>
      write<{ added: number }>(via, ['POST', `${BOOKS}/accounts/start`], { entityId }),
    addAccount: (entityId: string, account: AccountPatch, key: string) =>
      write<BookAccount>(
        via,
        ['POST', `${BOOKS}/accounts`],
        { entityId, ...account },
        {
          idempotencyKey: key,
        },
      ),
    ledger: (accountId: string, from: string, to: string, cursor?: string) =>
      read<AccountLedger>(
        via,
        `${BOOKS}/ledger${queryOf({ accountId, from, to, limit: PAGE, cursor })}`,
      ),
  };
}

function journalCalls(via: Caller) {
  return {
    entries: (entityId: string, filter: Partial<EntryFilter>, cursor?: string) =>
      read<Page<JournalEntry>>(
        via,
        `${BOOKS}/entries${queryOf({ entity: entityId, ...filter, limit: PAGE, cursor })}`,
      ),
    entry: (id: string) => read<JournalEntry>(via, pathOf('entries', id)),
    addEntry: (entityId: string, body: EntryBody, key: string) =>
      write<JournalEntry>(
        via,
        ['POST', `${BOOKS}/entries`],
        { entityId, ...body },
        {
          idempotencyKey: key,
        },
      ),
    reverse: (entry: JournalEntry, reason: string, date: string | null) =>
      write<JournalEntry>(
        via,
        ['POST', `${pathOf('entries', entry.id)}/reversal`],
        { reason, ...(date ? { date } : {}) },
        tag(entry.version),
      ),
    propose: (entityId: string, request: ProposalRequest, key: string) =>
      write<ProposalResult>(
        via,
        ['POST', `${BOOKS}/proposals`],
        { entityId, ...request },
        {
          idempotencyKey: key,
        },
      ),
    rules: (entityId: string) =>
      read<{ items: PostingRule[] }>(via, `${BOOKS}/posting-rules${queryOf({ entityId })}`),
    saveRule: (entityId: string, rule: string, change: PostingRuleChange) =>
      write<PostingRule>(via, ['PUT', `${BOOKS}/posting-rules/${seg(rule)}`], {
        entityId,
        ...change,
      }),
  };
}

function bankCalls(via: Caller) {
  return {
    movements: (entityId: string, status: '' | MovementStatus, cursor?: string) =>
      read<Page<BankMovement>>(
        via,
        `${BOOKS}/bank-movements${queryOf({ entity: entityId, status, limit: PAGE, cursor })}`,
      ),
    movement: (id: string) => read<MovementView>(via, pathOf('bank-movements', id)),
    suggestions: (id: string) =>
      read<{ items: Suggestion[] }>(via, `${pathOf('bank-movements', id)}/suggestions`),
    accept: (movement: BankMovement, items: MatchItem[], key: string) =>
      write<MovementView>(
        via,
        ['POST', `${pathOf('bank-movements', movement.id)}/matches`],
        { items },
        { ...tag(movement.version), idempotencyKey: key },
      ),
    undo: (movement: BankMovement, matchId: string) =>
      write<MovementView>(
        via,
        ['POST', `${pathOf('bank-movements', movement.id)}/undo`],
        { matchId },
        tag(movement.version),
      ),
    takeStatement: (
      body: { entityId: string; accountId: string; fileId: string; iban?: string },
      key: string,
    ) =>
      write<StatementTaken>(via, ['POST', `${BOOKS}/bank-statements`], body, {
        idempotencyKey: key,
      }),
  };
}

function assetCalls(via: Caller) {
  return {
    assets: (entityId: string, status: '' | 'active' | 'disposed', cursor?: string) =>
      read<Page<FixedAsset>>(
        via,
        `${BOOKS}/assets${queryOf({ entity: entityId, status, limit: PAGE, cursor })}`,
      ),
    addAsset: (entityId: string, body: AssetBody, key: string) =>
      write<FixedAsset>(
        via,
        ['POST', `${BOOKS}/assets`],
        { entityId, ...body },
        {
          idempotencyKey: key,
        },
      ),
    plans: (id: string) => read<AssetPlans>(via, `${pathOf('assets', id)}/plan`),
    categories: (year: string) =>
      read<AssetCategories>(via, `${BOOKS}/asset-categories${queryOf({ year })}`),
  };
}

function periodCalls(via: Caller) {
  return {
    desk: (entityId: string, month: string) =>
      read<BookDesk>(via, `${BOOKS}/companies/${seg(entityId)}/months/${seg(month)}`),
    firmMonth: (month: string) => read<FirmMonth>(via, `${BOOKS}/firm-months/${seg(month)}`),
    openMonth: (entityId: string, period: string, key: string) =>
      write<BookPeriod>(
        via,
        ['POST', `${BOOKS}/months`],
        { entityId, period },
        {
          idempotencyKey: key,
        },
      ),
    openYear: (entityId: string, year: number, key: string) =>
      write<BookPeriod>(
        via,
        ['POST', `${BOOKS}/years`],
        { entityId, year },
        {
          idempotencyKey: key,
        },
      ),
    years: (entityId: string) =>
      read<Page<BookPeriod>>(via, `${BOOKS}/years${queryOf({ entity: entityId, limit: PAGE })}`),
    periodView: (kind: PeriodKind, id: string) => read<PeriodView>(via, `${pathOf(kind, id)}/view`),
  };
}

function reportCalls(via: Caller) {
  return {
    trialBalance: (entityId: string, from: string, to: string) =>
      read<TrialBalance>(via, `${BOOKS}/trial-balance${queryOf({ entityId, from, to })}`),
    openItems: (entityId: string, asOf: string) =>
      read<OpenItems>(via, `${BOOKS}/open-items${queryOf({ entityId, asOf })}`),
    yearFigures: (entityId: string, year: string) =>
      read<YearFigures>(via, `${BOOKS}/year-figures${queryOf({ entityId, year })}`),
  };
}

/**
 * The books of client companies in the firm API (TX29, `/api/firm/v1/books`): accounts, journal, proposals, bank, fixed
 * assets, reports and the close. 404 while `firm.bookkeeping` is off. Status texts come in the member's language.
 */
export function booksCalls(api: Requester, language: () => 'bg' | 'en') {
  const via: Caller = { api, language };
  return {
    ...recordCalls(via),
    ...accountCalls(via),
    ...journalCalls(via),
    ...bankCalls(via),
    ...assetCalls(via),
    ...periodCalls(via),
    ...reportCalls(via),
  };
}

export type BooksCalls = ReturnType<typeof booksCalls>;
