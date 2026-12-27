import type { TaxEngineApi } from '@taxfiller/api-types';
import type { RecordUpstream } from '../clients/records.js';
import { corporateLayoutCall } from './bookCalls.js';

type Layout = TaxEngineApi.components['schemas']['CorporateLayout'];

/** The tax depreciation categories of a year; none when the rule pack has no company tax or did not answer. */
export interface AssetCategories {
  year: number;
  known: boolean;
  packVersion: string | null;
  items: Layout['assetCategories'];
}

/** The categories a fixed asset can have for tax (TX29), from the rule pack: names, highest rates and their conditions. */
export async function assetCategories(
  upstream: RecordUpstream,
  token: string,
  year: number,
): Promise<AssetCategories> {
  const res = await upstream
    .call('taxengine', token, corporateLayoutCall(year))
    .catch(() => undefined);
  if (res?.status !== 200) return { year, known: false, packVersion: null, items: [] };
  const layout = res.body as Layout;
  return {
    year,
    known: true,
    packVersion: layout.basis.packVersion,
    items: layout.assetCategories,
  };
}
