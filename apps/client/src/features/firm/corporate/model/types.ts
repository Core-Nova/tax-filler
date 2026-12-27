import type { BffFirmApi } from '@taxfiller/api-types';
import type { MonthStatus } from '../../accounting/model/monthMoves';
import type { RecordOf } from '../../accounting/model/recordOf';

type Schemas = BffFirmApi.components['schemas'];

export type CorporateYearData = Schemas['CorporateYearData'];
export type CorporateYearPatch = Schemas['CorporateYearPatch'];
export type CorporateYear = RecordOf<CorporateYearData, MonthStatus>;
export type CorporateYearView = Omit<Schemas['CorporateYearView'], 'year'> & {
  year: CorporateYear;
};
export interface CorporateYearPage {
  items: CorporateYear[];
  nextCursor: string | null;
}

export type CorporateLayout = Schemas['CorporateLayout'];
export type CorporateOption = Schemas['CorporateOption'];
export type AdjustmentOption = Schemas['CorporateAdjustmentOption'];
export type CorporateResult = Schemas['CorporateResult'];
export type CorporateBasis = Schemas['CorporateBasis'];
export type CorporateSummary = Schemas['CorporateSummary'];
export type CorporateLine = Schemas['CorporateLine'];
export type CorporateAssetYear = Schemas['CorporateAssetYear'];
export type CorporateDue = Schemas['CorporateDue'];
export type CorporateSnapshot = Schemas['CorporateSnapshot'];
export type CorporateSnapshotDetail = Schemas['CorporateSnapshotDetail'];
/** A finding of a stored year or of a check nobody stores; the two spell the severity in different case. */
export type CorporateFinding = Omit<Schemas['CorporateFinding'], 'severity'> & { severity: string };
export type AdvancesInput = Schemas['CorporateAdvancesInput'];
export type AdvancesResult = Schemas['CorporateAdvancesResult'];
export type WithholdingInput = Schemas['CorporateWithholdingInput'];
export type WithholdingResult = Schemas['CorporateWithholdingResult'];
export type SizeInput = Schemas['CorporateSizeInput'];
export type SizeResult = Schemas['CorporateSizeResult'];
