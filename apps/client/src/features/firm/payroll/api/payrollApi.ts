import type { HistoryPage } from '@taxfiller/api-types';
import {
  type Caller,
  MERGE_PATCH,
  read,
  type Requester,
  seg,
  SLOW_MS,
  tag,
  write,
} from '../../accounting/api/requests';
import type {
  Absence,
  AbsenceCreate,
  AbsencePatch,
  CivilCreate,
  CivilPatch,
  CivilPayment,
  Comparison,
  Contract,
  ContractCreate,
  ContractPatch,
  DeclarationData,
  FirmMonth,
  InputList,
  InputValues,
  ListedPerson,
  MonthDue,
  MonthList,
  PageOf,
  PayrollLayout,
  PayrollRun,
  PayrollSnapshot,
  PayslipDetail,
  PayslipList,
  Person,
  PersonCreate,
  PersonPatch,
  RunPatch,
  RunView,
} from '../model/types';

/** Records read at a time, and how many pages of a list are read before it says that it is cut. */
const PAGE = '100';
const MOST_PAGES = 10;

/** The records an employer has, by route segment; each is created, corrected and deleted in the same way. */
interface Records {
  people: { record: Person; create: PersonCreate; patch: PersonPatch };
  contracts: { record: Contract; create: ContractCreate; patch: ContractPatch };
  absences: { record: Absence; create: AbsenceCreate; patch: AbsencePatch };
  'civil-payments': { record: CivilPayment; create: CivilCreate; patch: CivilPatch };
}
export type RecordList = keyof Records;

const path = (list: RecordList | 'runs', id: string) => `/payroll/${list}/${seg(id)}`;
const at = (revision: number | undefined) => (revision ? `?revision=${String(revision)}` : '');
const edited = (version: number) => ({ ...tag(version), contentType: MERGE_PATCH });

/** What an item of each list is; the list of people holds names only. */
interface Listed {
  people: ListedPerson;
  contracts: Contract;
  absences: Absence;
  'civil-payments': CivilPayment;
}

/** Every record of a list, page by page; `truncated` when there are more than a screen should hold. */
async function readAll<L extends keyof Listed>(
  via: Caller,
  list: L,
  filter: Record<string, string>,
): Promise<{ items: Listed[L][]; truncated: boolean }> {
  const items: Listed[L][] = [];
  let cursor: string | null = null;
  for (let page = 0; page < MOST_PAGES; page += 1) {
    const query = new URLSearchParams({ ...filter, limit: PAGE, ...(cursor ? { cursor } : {}) });
    const answer: PageOf<Listed[L]> = await read<PageOf<Listed[L]>>(
      via,
      `/payroll/${list}?${query.toString()}`,
    );
    items.push(...answer.items);
    cursor = answer.nextCursor;
    if (!cursor) return { items, truncated: false };
  }
  return { items, truncated: true };
}

/** The people of an employer and what each has: contracts, absences and civil payments. */
function recordCalls(via: Caller) {
  return {
    people: (entity: string) => readAll(via, 'people', { entity }),
    person: (id: string) => read<Person>(via, path('people', id)),
    contracts: (filter: { entity: string; month?: string } | { person: string }) =>
      readAll(via, 'contracts', { ...filter }),
    absences: (entity: string, month: string) => readAll(via, 'absences', { entity, month }),
    civilPayments: (entity: string, month: string) =>
      readAll(via, 'civil-payments', { entity, month }),
    create: <K extends RecordList>(list: K, body: Records[K]['create'], key: string) =>
      write<Records[K]['record']>(via, ['POST', `/payroll/${list}`], body, { idempotencyKey: key }),
    edit: <K extends RecordList>(
      list: K,
      id: string,
      patch: Records[K]['patch'],
      version: number,
    ) => write<Records[K]['record']>(via, ['PATCH', path(list, id)], patch, edited(version)),
    remove: (list: RecordList | 'runs', id: string, version: number) =>
      write<undefined>(via, ['DELETE', path(list, id)], undefined, tag(version)),
    movePerson: (id: string, to: string, version: number) =>
      write<Person>(via, ['POST', `${path('people', id)}/transitions`], { to }, tag(version)),
    amend: (id: string, from: string, changes: Record<string, unknown>, version: number) =>
      write<Contract>(
        via,
        ['POST', `${path('contracts', id)}/amendments`],
        { from, changes },
        tag(version),
      ),
    historyOf: (list: RecordList | 'runs', id: string) =>
      read<HistoryPage>(via, `${path(list, id)}/history`),
  };
}

/** One month of an employer: its numbers, computation, sheet, declarations, closes and moves. */
function runCalls(via: Caller) {
  return {
    openRun: (entityId: string, period: string, key: string) =>
      write<PayrollRun>(
        via,
        ['POST', '/payroll/runs'],
        { entityId, period },
        { idempotencyKey: key },
      ),
    editRun: (id: string, patch: RunPatch, version: number) =>
      write<PayrollRun>(via, ['PATCH', path('runs', id)], patch, edited(version)),
    moveRun: (id: string, to: string, input: Record<string, string>, version: number) =>
      write<PayrollRun>(
        via,
        ['POST', `${path('runs', id)}/transitions`],
        Object.keys(input).length > 0 ? { to, input } : { to },
        { ...tag(version), timeoutMs: SLOW_MS },
      ),
    compute: (id: string, version: number) =>
      write<PayrollRun>(via, ['POST', `${path('runs', id)}/compute`], undefined, {
        ...tag(version),
        timeoutMs: SLOW_MS,
      }),
    view: (id: string) => read<RunView>(via, `${path('runs', id)}/view`, true),
    inputs: (id: string) => read<InputList>(via, `${path('runs', id)}/inputs`),
    saveInput: (id: string, contractId: string, values: InputValues, version: number) =>
      write<PayrollRun>(
        via,
        ['PUT', `${path('runs', id)}/inputs/${seg(contractId)}`],
        values,
        tag(version),
      ),
    payslips: (id: string, revision?: number) =>
      read<PayslipList>(via, `${path('runs', id)}/payslips${at(revision)}`),
    payslip: (id: string, ref: string, revision?: number) =>
      read<PayslipDetail>(via, `${path('runs', id)}/payslips/${seg(ref)}${at(revision)}`),
    declarations: (id: string, revision?: number) =>
      read<DeclarationData>(via, `${path('runs', id)}/declarations${at(revision)}`),
    comparison: (id: string) => read<Comparison>(via, `${path('runs', id)}/comparison`),
    snapshots: (id: string) =>
      read<{ items: PayrollSnapshot[] }>(via, `${path('runs', id)}/snapshots`),
  };
}

/**
 * The payroll part of the firm API (TX18, `/api/firm/v1/payroll`): 404 while `firm.payroll` or `firm.accounting` is off.
 * Nothing of it is kept outside the screen that asked, and no write is repeated.
 */
export function payrollCalls(api: Requester, language: () => 'bg' | 'en') {
  const via: Caller = { api, language };
  return {
    ...recordCalls(via),
    ...runCalls(via),
    layout: (year: string) => read<PayrollLayout>(via, `/payroll/layout?year=${seg(year)}`, true),
    due: (month: string) => read<MonthDue>(via, `/payroll/due/${seg(month)}`),
    months: (entity: string, cursor?: string) => {
      const query = new URLSearchParams({ entity, ...(cursor ? { cursor } : {}) });
      return read<MonthList>(via, `/payroll/months?${query.toString()}`, true);
    },
    firmMonth: (month: string) => read<FirmMonth>(via, `/payroll/months/${seg(month)}`, true),
  };
}

export type PayrollCalls = ReturnType<typeof payrollCalls>;
