import type { HistoryPage } from '@taxfiller/api-types';
import {
  type Caller,
  MERGE_PATCH,
  type Requester,
  SLOW_MS,
  read,
  seg,
  tag,
  write,
} from '../../accounting/api/requests';
import type {
  AdvancesInput,
  AdvancesResult,
  CorporateLayout,
  CorporateSnapshot,
  CorporateSnapshotDetail,
  CorporateYear,
  CorporateYearPage,
  CorporateYearPatch,
  CorporateYearView,
  SizeInput,
  SizeResult,
  WithholdingInput,
  WithholdingResult,
} from '../model/types';

const YEARS = '/corporate/years';
const yearPath = (id: string) => `${YEARS}/${seg(id)}`;
const checkPath = (what: string, year: number) => `/corporate/${what}?year=${String(year)}`;

/**
 * The company tax part of the firm API (TX19, `/api/firm/v1/corporate`): the tax years of a company, their computation and
 * closes, and the checks nobody stores. 404 while `firm.corporate_tax` is off.
 */
export function corporateCalls(api: Requester, language: () => 'bg' | 'en') {
  const via: Caller = { api, language };
  return {
    years: (entityId: string, cursor?: string) => {
      const query = new URLSearchParams({ entity: entityId, ...(cursor ? { cursor } : {}) });
      return read<CorporateYearPage>(via, `${YEARS}?${query.toString()}`);
    },
    open: (entityId: string, taxYear: number, key: string) =>
      write<CorporateYear>(via, ['POST', YEARS], { entityId, taxYear }, { idempotencyKey: key }),
    view: (id: string) => read<CorporateYearView>(via, `${yearPath(id)}/view`),
    edit: (id: string, patch: CorporateYearPatch, version: number) =>
      write<CorporateYear>(via, ['PATCH', yearPath(id)], patch, {
        ...tag(version),
        contentType: MERGE_PATCH,
      }),
    remove: (id: string, version: number) =>
      write<undefined>(via, ['DELETE', yearPath(id)], undefined, tag(version)),
    compute: (id: string, version: number) =>
      write<CorporateYear>(via, ['POST', `${yearPath(id)}/compute`], undefined, {
        ...tag(version),
        timeoutMs: SLOW_MS,
      }),
    carry: (id: string, version: number) =>
      write<CorporateYear>(via, ['POST', `${yearPath(id)}/carry`], undefined, {
        ...tag(version),
        timeoutMs: SLOW_MS,
      }),
    move: (id: string, to: string, input: Record<string, string>, version: number) =>
      write<CorporateYear>(
        via,
        ['POST', `${yearPath(id)}/transitions`],
        Object.keys(input).length > 0 ? { to, input } : { to },
        { ...tag(version), timeoutMs: SLOW_MS },
      ),
    history: (id: string) => read<HistoryPage>(via, `${yearPath(id)}/history`),
    snapshots: (id: string) =>
      read<{ items: CorporateSnapshot[] }>(via, `${yearPath(id)}/snapshots`),
    snapshot: (id: string, revision: number) =>
      read<CorporateSnapshotDetail>(via, `${yearPath(id)}/snapshots/${String(revision)}`),
    layout: (year: number) => read<CorporateLayout>(via, checkPath('layout', year)),
    advances: (year: number, input: AdvancesInput) =>
      write<AdvancesResult>(via, ['POST', checkPath('advances', year)], input),
    withholding: (year: number, input: WithholdingInput) =>
      write<WithholdingResult>(via, ['POST', checkPath('withholding', year)], input),
    size: (year: number, input: SizeInput) =>
      write<SizeResult>(via, ['POST', checkPath('size', year)], input),
  };
}

export type CorporateCalls = ReturnType<typeof corporateCalls>;
