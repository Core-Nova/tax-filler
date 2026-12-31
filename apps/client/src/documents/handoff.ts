/**
 * The phone side of the desktop-to-phone hand-off (flag `documents.qr_handoff`): the link the QR code carries opens
 * `/documents?handoff=<code>`; the code is traded once for the case the upload continues on. The code goes in the
 * body of the call, never in another address, and is not kept after the trade.
 */
import { ApiError, type Api } from '../api/client';

/** A code that can be one: the same shape the link parser lets through. */
const CODE = /^[A-Za-z0-9_-][A-Za-z0-9_.~-]{5,199}$/;

export type HandoffResult = { ok: true; caseId: string } | { ok: false; code: string };

/** The `?handoff=` value as one trimmed string, or undefined when it is missing or not shaped like a code. */
export function handoffCodeFrom(param: string | string[] | undefined): string | undefined {
  const first = (Array.isArray(param) ? param[0] : param)?.trim();
  return first !== undefined && CODE.test(first) ? first : undefined;
}

/** Trades the code for the case id; a failure comes back as the problem code to show, never a throw. */
export async function redeemHandoffCase(
  api: Pick<Api, 'redeemHandoff'>,
  code: string,
): Promise<HandoffResult> {
  try {
    return { ok: true, caseId: (await api.redeemHandoff(code)).caseId };
  } catch (e) {
    return { ok: false, code: e instanceof ApiError ? e.code : 'generic' };
  }
}
