/**
 * Which actions are destructive (AF48): shown red, never primary and always confirmed. Pure rules on the action key
 * the server sends (`remove`, `revoke`, `withdraw`, `write_off`, `credit`, `deactivate`, `delete`, `void`).
 */
const DESTRUCTIVE =
  /^(remove|revoke|withdraw|write[_-]?off|delete|credit|credit[_-]?note|deactivate|void)(\b|_|-|$)/;

const NEEDS_REASON = /^write[_-]?off/;

/** The action kinds of a record envelope that never need a key to be recognised. */
export function isDestructiveAction(action: { key: string; kind?: string }): boolean {
  return action.kind === 'delete' || DESTRUCTIVE.test(action.key);
}

/** A write-off asks for a reason before it is made. */
export function needsReason(action: { key: string }): boolean {
  return NEEDS_REASON.test(action.key);
}
