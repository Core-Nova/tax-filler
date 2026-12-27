import type { BffFirmApi } from '@taxfiller/api-types';
import type { MonthStatus } from '../../accounting/model/monthMoves';
import type { RecordOf } from '../../accounting/model/recordOf';

type Schemas = BffFirmApi.components['schemas'];

export type PersonData = Schemas['PayrollPersonData'];
export type PersonCreate = Schemas['PayrollPersonCreate'];
export type PersonPatch = Schemas['PayrollPersonPatch'];
export type BirthGroup = PersonData['birthGroup'];
export type IdentifierKind = NonNullable<PersonData['identifierKind']>;
export type ContractTerms = Schemas['PayrollContractTerms'];
export type ContractCreate = Schemas['PayrollContractCreate'];
export type ContractPatch = Schemas['PayrollContractPatch'];
export type AbsenceCreate = Schemas['PayrollAbsenceCreate'];
export type AbsencePatch = Schemas['PayrollAbsencePatch'];
export type CivilCreate = Schemas['PayrollCivilPaymentCreate'];
export type CivilPatch = Schemas['PayrollCivilPaymentPatch'];
export type RunPatch = Schemas['PayrollRunPatch'];
export type RunTotals = Schemas['PayrollRunTotals'];
export type AccountSum = Schemas['PayrollAccountSum'];
export type TaxPaid = Schemas['PayrollTaxPaid'];
export type KindAmount = Schemas['PayrollKindAmount'];
export type InputValues = Schemas['PayrollInputValues'];
export type ContractInput = Schemas['PayrollContractInput'];
export type InputList = Schemas['PayrollInputList'];
export type PayslipSummary = Schemas['PayslipSummary'];
export type PayslipList = Schemas['PayslipList'];
export type PayslipDetail = Schemas['PayslipDetail'];
export type Payslip = Schemas['Payslip'];
export type ComputedPay = Schemas['PayrollComputedPay'];
export type ComputedCivil = Schemas['PayrollComputedCivil'];
export type ContributionLine = Schemas['PayrollContributionLine'];
export type IncomeTax = Schemas['PayrollIncomeTax'];
export type PayLine = Schemas['PayrollPayLine'];
export type PayrollFinding = Schemas['PayrollFinding'];
export type DeclarationData = Schemas['PayrollDeclarationData'];
export type Declaration1Row = Schemas['PayrollDeclaration1Row'];
export type Declaration6Column = Schemas['PayrollDeclaration6Column'];
export type Correction = Schemas['PayrollCorrection'];
export type MissingItem = Schemas['PayrollMissingItem'];
export type PayrollSnapshot = Schemas['PayrollSnapshot'];
export type PayrollLayout = Schemas['PayrollLayout'];
export type PayrollCode = Schemas['PayrollCode'];
export type PayrollField = Schemas['PayrollField'];
export type DueDate = Schemas['PayrollDueDate'];
export type MonthDue = Schemas['PayrollMonthDue'];
export type EngineNote = Schemas['VatEngineNote'];
export type MonthItem = Schemas['PayrollMonthItem'];
export type MonthList = Schemas['PayrollMonthList'];
export type FirmMonth = Schemas['PayrollFirmMonth'];
export type FirmMonthRow = Schemas['PayrollFirmMonthRow'];
export type Comparison = Schemas['PayrollComparison'];
export type ComparedRow = Schemas['PayrollComparedRow'];

export type Person = RecordOf<PersonData, 'active' | 'archived'>;
/** A person in a list: the name and the birth group only; what is sensitive comes with the person alone. */
export type ListedPerson = RecordOf<Schemas['PayrollPersonSummary'], 'active' | 'archived'>;
export type Contract = RecordOf<Schemas['PayrollContractData'], string>;
export type Absence = RecordOf<Schemas['PayrollAbsenceData'], string>;
export type CivilPayment = RecordOf<Schemas['PayrollCivilPaymentData'], string>;
export type PayrollRun = RecordOf<Schemas['PayrollRunData'], MonthStatus>;
export type RunView = Omit<Schemas['PayrollRunView'], 'run'> & { run: PayrollRun };

export interface PageOf<T> {
  items: T[];
  nextCursor: string | null;
}
