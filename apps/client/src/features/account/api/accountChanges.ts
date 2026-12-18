import type { Api } from '../../../api/client';
import type { EmailChangeSent, EndedCount } from '../model/accountChanges';

/**
 * A new password (G17a). 403 `reauthentication_required` without a recent sign-in, 400 `weak_password`, 409 `no_password`
 * (an account that signs in with Google only sets one through "Forgot password").
 */
export function changePassword(api: Api, newPassword: string): Promise<EndedCount> {
  return api.request<EndedCount>('POST', '/api/v1/account/password', { newPassword });
}

/** Asks for a link to the new address (G17a). 403 `reauthentication_required`, 400 `same_email`, 429 `too_many_requests`. */
export function requestEmailChange(api: Api, email: string): Promise<EmailChangeSent> {
  return api.request<EmailChangeSent>('POST', '/api/v1/account/email-change', { email });
}

/** Confirms the change with the token of the link (G17a). 400 `invalid_token`, 409 `email_unavailable`. */
export function confirmEmailChange(api: Api, token: string): Promise<EndedCount> {
  return api.request<EndedCount>('POST', '/api/v1/account/email-change/confirm', { token });
}
