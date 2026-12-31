import type { UpstreamResponse } from '../upstream.js';

/**
 * V47: the firm's own AML hold is nothing a client may learn of (ЗМИП чл. 80 [verify]). practice-service never sends
 * `clearance_required` to a portal route; should it, the person is told only that the step is not possible now.
 */
export function withoutFirmHold(res: UpstreamResponse): UpstreamResponse {
  const code = (res.body as { code?: unknown } | undefined)?.code;
  if (code !== 'clearance_required') return res;
  const neutral = 'transition_not_allowed';
  return {
    status: 409,
    body: {
      type: `https://taxfiller.example/problems/${neutral}`,
      title: 'The request could not be completed',
      status: 409,
      code: neutral,
    },
  };
}

/** The member notices about a hold: never shown to a client, whatever the list holds. */
export const FIRM_HOLD_NOTICES: ReadonlySet<string> = new Set(['practice.proposal.start_held']);
