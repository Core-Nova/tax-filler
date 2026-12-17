import type { Api } from '../../../api/client';
import type { AccountTier } from '../model/tier';

const PATH = '/api/v1/me/tier';

/** The account tier, read fresh from identity (AC02). */
export function fetchAccountTier(api: Api): Promise<AccountTier> {
  return api.request<AccountTier>('GET', PATH);
}

/** Back to a personal account; refused (409) while clients' grants run or the person is a firm partner. */
export function downgradeAccount(api: Api): Promise<AccountTier> {
  return api.request<AccountTier>('POST', `${PATH}/downgrade`);
}
