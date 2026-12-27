import type { BffFirmApi } from '@taxfiller/api-types';

type Schemas = BffFirmApi.components['schemas'];
/** The contract writes a record as the envelope plus its data; here the data is always there. */
type RecordOf<Data, Key extends string> = Omit<Schemas['RecordEnvelope'], 'data' | 'status'> & {
  data: Data;
  status: Schemas['Status'] & { key: Key };
};

export interface Page<T> {
  items: T[];
  nextCursor: string | null;
}

export type Status = Schemas['Status'];
/** A sentence of the service in both languages, with the code behind it. */
export type Note = Schemas['VatEngineNote'];

export type AccountType = Schemas['BookAccountType'];
export type AccountRole = Schemas['BookAccountRole'];
export type AccountTag = Schemas['BookAccountTag'];
export type AccountPatch = Partial<
  Pick<
    Schemas['BookAccountData'],
    'code' | 'name' | 'nameEn' | 'type' | 'role' | 'taxTag' | 'parentCode' | 'verify'
  >
>;
export type BookAccount = RecordOf<Schemas['BookAccountData'], 'active' | 'closed'>;
export interface BookChart {
  items: BookAccount[];
  truncated: boolean;
}

export type JournalSource = Schemas['JournalSource'];
export type JournalLine = Schemas['BookJournalLine'];
export type JournalLineInput = Schemas['JournalLineInput'];
export type JournalEntry = RecordOf<Schemas['JournalEntryData'], 'draft' | 'posted'>;
/** What a person types of an entry; the same for a new one and for a changed draft. */
export type EntryBody = Pick<
  Schemas['JournalEntryCreate'],
  'entryDate' | 'description' | 'lines'
> & {
  document: Schemas['BookDocument'] | null;
};

export type PostingRule = Schemas['PostingRule'];
export type PostingRuleChange = Omit<Schemas['PostingRuleChange'], 'entityId'>;
export type ProposalRequest = Omit<Schemas['BookProposalRequest'], 'entityId'>;
export type ProposalSource = ProposalRequest['source'];
export type Skipped = Schemas['BookProposalSkipped'];
export interface ProposalResult {
  entries: JournalEntry[];
  skipped: Skipped[];
}

export type MovementStatus = 'open' | 'partly' | 'matched' | 'ignored';
export type BankMovement = RecordOf<Schemas['BankMovementData'], MovementStatus>;
export type BankMatch = Schemas['BankMatch'];
export type MovementView = Omit<Schemas['BankMovementView'], 'movement'> & {
  movement: BankMovement;
};
export type Suggestion = Schemas['MatchSuggestion'];
export type MatchItem = Schemas['BankMatchItem'];
export type StatementTaken = Schemas['BookStatementTaken'];

export type FixedAsset = RecordOf<Schemas['FixedAssetData'], 'active' | 'disposed'>;
export type AssetBody = Omit<Schemas['FixedAssetCreate'], 'entityId'>;
export type AssetPlans = Schemas['FixedAssetPlans'];
export type PlanYear = Schemas['PlanYear'];
export type AssetCategories = Schemas['BookAssetCategories'];

export type PeriodStatus = 'open' | 'checked' | 'approved' | 'closed' | 'filed';
export type BookPeriod = RecordOf<Schemas['BookPeriodData'], PeriodStatus>;
export type PeriodKind = 'months' | 'years';
export type ChecklistItem = Schemas['BookChecklistItem'];
export type PeriodView = Omit<Schemas['BookPeriodView'], 'period'> & { period: BookPeriod };
export type BookDesk = Omit<Schemas['BookDesk'], 'month'> & { month: BookPeriod | null };
export type FirmMonth = Schemas['BookFirmMonth'];
export type FirmMonthRow = Schemas['BookFirmMonthRow'];

export type Sides = Schemas['Sides'];
export type TrialBalance = Schemas['TrialBalance'];
export type AccountLedger = Schemas['AccountLedger'];
export type OpenItem = Schemas['OpenItem'];
export type OpenItems = Schemas['OpenItems'];
export type PartnerItems = Schemas['PartnerItems'];
export type AgeBand = Schemas['AgeBand'];
export type YearFigures = Schemas['YearFigures'];

/** What the journal asks for; an empty value is no filter. */
export interface EntryFilter {
  status: '' | 'draft' | 'posted';
  source: '' | JournalSource;
  account: string;
  from: string;
  to: string;
  q: string;
}
