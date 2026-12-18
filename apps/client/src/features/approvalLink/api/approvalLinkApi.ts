import { apiGet, apiRequest, type Requester } from '../../../api/typed';
import type { LinkCase, LinkRecord } from '../model/approvalLink';

/**
 * The BFF calls of client approval by link (AC07). The accountant's two run under the case routes (the custodian
 * session); the page's run without a session: the link token goes in a body, never in a URL of an API call, and the
 * approval token stays in the BFF's HttpOnly cookie.
 */

export const sendApprovalLink = (api: Requester, caseId: string) =>
  apiRequest(api, 'post', '/api/v1/cases/{id}/approval-link', { params: { id: caseId } });

export async function listApprovalLinks(api: Requester, caseId: string): Promise<LinkRecord[]> {
  const res = await apiGet(api, '/api/v1/cases/{id}/approval-links', { params: { id: caseId } });
  return res.items as LinkRecord[];
}

export const openLink = (api: Requester, token: string) =>
  apiRequest(api, 'post', '/api/v1/approval-links/open', { body: { token } });

export const sendLinkCode = (api: Requester, token: string) =>
  apiRequest(api, 'post', '/api/v1/approval-links/code', { body: { token } });

export const verifyLinkCode = (api: Requester, token: string, code: string) =>
  apiRequest(api, 'post', '/api/v1/approval-links/verify', { body: { token, code: code.trim() } });

export async function linkedCase(api: Requester): Promise<LinkCase> {
  return (await apiGet(api, '/api/v1/approval-links/case')) as unknown as LinkCase;
}

export const decideLink = (api: Requester, decision: 'approve' | 'decline', reason?: string) =>
  apiRequest(api, 'post', '/api/v1/approval-links/decision', {
    body: decision === 'approve' ? { decision } : { decision, reason: (reason ?? '').trim() },
  });
