/** Which returns "Delete this return" is offered for (V49). The server decides again; this only hides the action. */

const DELETABLE: ReadonlySet<string> = new Set([
  'in_progress',
  'ready_for_review',
  'prepared',
  'awaiting_client_approval',
  'abandoned',
]);

export const isDeletableStatus = (status: string): boolean => DELETABLE.has(status);

/** The flag is on, the person is in the app as themselves (not acting for a client) and the status allows it. */
export function canDeleteReturn(input: {
  flagOn: boolean;
  acting: boolean;
  status: string;
}): boolean {
  return input.flagOn && !input.acting && isDeletableStatus(input.status);
}

/** Refusals with their own words here; every other code shows the app's usual text. */
const OWN_TEXT: ReadonlySet<string> = new Set([
  'case_changed',
  'case_not_deletable',
  'case_held_by_workspace',
  'audit_unavailable',
]);

export const hasOwnText = (code: string): boolean => OWN_TEXT.has(code);
