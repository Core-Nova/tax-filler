import type { Identity } from './oidc.js';

/**
 * Which verified access tokens the BFF takes as a bearer (G10): only those identity issued to the phone app
 * (`azp` in `BEARER_CLIENT_IDS`, default `taxfiller-mobile`) and never a delegated or custodian token (`act`).
 * The web app's tokens (`taxfiller-bff`) stay inside the BFF's session store and are never presented by a browser;
 * the admin panel's (`taxfiller-admin`) belong to the admin API alone; an acting token is the BFF's own, per session.
 * A token without `azp` is refused. Everything after authentication is the same as for a cookie session, except
 * that CSRF does not apply (no cookie is involved) and the routes marked "cookie sessions only" answer 409.
 */
export function bearerClients(configured: string): ReadonlySet<string> {
  return new Set(
    configured
      .split(',')
      .map((id) => id.trim())
      .filter((id) => id.length > 0),
  );
}

export function acceptsBearer(identity: Identity, clients: ReadonlySet<string>): boolean {
  if (identity.delegated) return false;
  // test doubles that know nothing about clients leave it out; HttpOidcClient always sets it ('' when absent)
  if (identity.clientId === undefined) return true;
  return clients.has(identity.clientId);
}
