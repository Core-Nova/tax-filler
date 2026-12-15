import { type Api, ApiError } from '../../../api/client';
import type { AccountantApplication, AccountantProfile } from '../model/accountantProfile';

const PATH = '/api/v1/accountant/profile';

/** The person's own request, or null before the first one. */
export async function fetchAccountantProfile(api: Api): Promise<AccountantProfile | null> {
  try {
    return await api.request<AccountantProfile>('GET', PATH);
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) return null;
    throw e;
  }
}

export function submitAccountantProfile(
  api: Api,
  application: AccountantApplication,
): Promise<AccountantProfile> {
  return api.request<AccountantProfile>('POST', PATH, application);
}
