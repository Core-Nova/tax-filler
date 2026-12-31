import type { AcceptedDocument, LegalAcceptances } from '@taxfiller/api-types';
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

/** V46: whether the person still has to accept the accountant terms (asked once a profile exists). */
export function fetchAccountantAcceptances(api: Api): Promise<LegalAcceptances> {
  return api.request<LegalAcceptances>('GET', `${PATH}/acceptances`);
}

export function acceptAccountantTerms(
  api: Api,
  acceptances: AcceptedDocument[],
): Promise<LegalAcceptances> {
  return api.request<LegalAcceptances>('POST', `${PATH}/acceptances`, { acceptances });
}
