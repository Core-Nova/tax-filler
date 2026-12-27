import { useCallback, useRef, useState } from 'react';
import { ApiError } from '../../../../api/client';
import { useLoad } from '../../../../api/query/useLoad';
import { useI18n } from '../../../../providers';
import { useAccountingApi } from '../../vat/hooks/useAccountingApi';
import type { AccountingProfile } from '../../vat/model/types';
import type { CorporateCalls } from '../api/corporateApi';
import type { CorporateLayout, CorporateYearView } from '../model/types';
import { useCorporateApi } from './useCorporateApi';

type CompanyYears = AccountingProfile['data']['companyYears'];

export interface YearData {
  view: CorporateYearView;
  /** The lists the forms are drawn from; null for a year whose rule pack has no company tax. */
  layout: CorporateLayout | null;
  /** Sales, assets and staff by year from the accounting profile; empty when it cannot be read. */
  companyYears: CompanyYears;
}

const NO_RULES = ['corporate_not_defined', 'tax_year_not_supported'];

/** A year without rules is shown without forms; every other failure is one. */
async function layoutOf(api: CorporateCalls, year: number): Promise<CorporateLayout | null> {
  try {
    return await api.layout(year);
  } catch (e) {
    if (e instanceof ApiError && NO_RULES.includes(e.code)) return null;
    throw e;
  }
}

/** Everything a tax year needs. The rules and the profile are read once, the year after every change. */
export function useYear(id: string) {
  const api = useCorporateApi();
  const accounting = useAccountingApi();
  const { lang } = useI18n();
  const [stamp, setStamp] = useState(0);
  const around = useRef<Omit<YearData, 'view'> | null>(null);
  const load = useLoad(async (): Promise<YearData> => {
    const view = await api.view(id);
    const { taxYear, entityId } = view.year.data;
    if (!around.current) {
      const [layout, profile] = await Promise.all([
        layoutOf(api, taxYear),
        accounting.profileOf(entityId).catch(() => null),
      ]);
      around.current = { layout, companyYears: profile?.data.companyYears ?? [] };
    }
    return { view, ...around.current };
  }, `${lang}:${id}`);
  const { reload: again } = load;
  const reload = useCallback(() => {
    setStamp((n) => n + 1);
    again();
  }, [again]);
  return { state: load.state, reload, stamp };
}
