import type { BffFirmApi } from '@taxfiller/api-types';

type Schemas = BffFirmApi.components['schemas'];
/** The contract writes a record as the envelope plus its data; here the data is always there. */
type RecordOf<Data, Key extends string> = Omit<Schemas['RecordEnvelope'], 'data' | 'status'> & {
  data: Data;
  status: Schemas['Status'] & { key: Key };
};

export type Ledger = Schemas['VatLedgerKey'];
export type Amounts = Schemas['VatDecimalMap'];
export type BgEn = Schemas['VatText'];
export type VatLayout = Schemas['VatLayout'];
export type VatColumn = Schemas['VatColumn'];
export type VatFinding = Schemas['VatFinding'];
export type VatReturn = Schemas['VatReturn'];
export type VatReturnCell = Schemas['VatReturnCell'];
export type VatNote = Schemas['VatEngineNote'];
export type VatMissing = Schemas['VatMissingItem'];
export type VatSnapshot = Schemas['VatSnapshot'];
export type VatDue = Schemas['VatDue'];
export type VatOutcome = Schemas['VatReturnOutcome'];
export type VatMonthItem = Schemas['VatMonthItem'];
export type VatMonthList = Schemas['VatMonthList'];
export type VatFirmMonth = Schemas['VatFirmMonth'];
export type VatFirmMonthRow = Schemas['VatFirmMonthRow'];
export type VatImportPreview = Schemas['VatImportPreview'];
export type VatPreviewLedger = Schemas['VatPreviewLedger'];
export type VatImport = Schemas['VatImport'];
export type VatSourceFile = Schemas['VatSourceFile'];
export type VatPostingRequest = Schemas['VatPostingRequest'];
export type VatPostedDocument = Schemas['VatPostedDocument'];
export type VatEntryData = Schemas['VatEntryData'];
export type VatEntryPatch = Schemas['VatEntryPatch'];
export type VatBulkAction = Schemas['VatBulkRequest']['action'];
export type VatBulkResult = Schemas['VatBulkResult'];
export type AccountingSettings = Schemas['AccountingSettings'];
export type ProfileData = Schemas['AccountingProfileData'];
export type ProfilePatch = Schemas['AccountingProfilePatch'];

export type PeriodStatus = 'open' | 'checked' | 'approved' | 'closed' | 'filed';
type EntryStatus = 'draft' | 'ready' | 'excluded';
export type VatPeriod = RecordOf<Schemas['VatPeriodData'], PeriodStatus>;
export type VatEntry = RecordOf<VatEntryData, EntryStatus>;
export type AccountingProfile = RecordOf<ProfileData, 'active' | 'archived'>;
export type VatMonthView = Omit<Schemas['VatMonthView'], 'period'> & { period: VatPeriod };

export interface VatEntryPage {
  items: VatEntry[];
  nextCursor: string | null;
}

/** What the ledger table asks for; an empty value is no filter. */
export interface EntryFilter {
  status: '' | EntryStatus;
  source: '' | VatEntryData['source'];
  q: string;
  duplicates: boolean;
}
