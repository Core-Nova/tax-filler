import type { OAuthClient } from './types';

/**
 * The web: no OAuth in the page. The browser signs in through the BFF (HttpOnly cookie, CSRF token), so no token ever
 * reaches a script; every method refuses. Phones get `defaultOAuth.native.ts`.
 */
function refuse(): Promise<never> {
  return Promise.reject(new Error('oauth_unavailable_on_web'));
}

export function createDefaultOAuth(): OAuthClient {
  return {
    available: false,
    authorize: refuse,
    exchange: refuse,
    refresh: refuse,
    revoke: refuse,
  };
}
