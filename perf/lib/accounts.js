/* global __ENV */
// The accounts of the firm and portal journeys. A firm needs staff approval and a portal contact an invitation, so
// setup() cannot create them the way it does for taxpayers: the owner makes them once in a stack they control
// (synthetic names on a reserved test domain, see perf/README.md) and passes them in the environment.
import { BASE } from './config.js';
import { assertOwnedTarget, assertSyntheticEmail, listOf } from './guard.js';

function accountsFrom(prefix, withTotp) {
  const emails = listOf(__ENV[`${prefix}_EMAILS`]);
  if (!emails.length)
    throw new Error(`${prefix}_EMAILS required (see perf/README.md, "Firm and portal journeys")`);
  if (!__ENV[`${prefix}_PASSWORD`]) throw new Error(`${prefix}_PASSWORD required`);
  const secrets = withTotp ? listOf(__ENV[`${prefix}_TOTP_SECRETS`]) : [];
  return emails.map((email, i) => ({
    email: assertSyntheticEmail(email),
    password: __ENV[`${prefix}_PASSWORD`],
    totpSecret: secrets[i],
  }));
}

/** Checks the target and returns the accounts of one journey kind ('LOAD_FIRM' or 'LOAD_PORTAL'). */
export function accountsOrFail(prefix) {
  assertOwnedTarget(BASE, __ENV.LOAD_ALLOW_HOST);
  return accountsFrom(prefix, true);
}
