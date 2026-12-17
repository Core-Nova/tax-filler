import { createDefaultAdapters } from '../../platform/defaultAdapters';
import { createDefaultOAuth } from '../../platform/defaultOAuth';
import type { OAuthSettings } from '../../platform';
import { APP_SCHEME } from '../links/model/deepLink';
import { TokenSession } from './model/tokenSession';

/** identity's public client for the phone app (registered in identity's `ClientsConfig`, G10). */
export const NATIVE_CLIENT_ID = 'taxfiller-mobile';

/** The redirect URI registered at identity, exactly: the app's scheme from app.json, path `auth/callback`. */
export const NATIVE_REDIRECT_URI = `${APP_SCHEME}//auth/callback`;

// written out in full so that Expo puts the value into the bundle at build time
const IDENTITY_URL = process.env.EXPO_PUBLIC_IDENTITY_URL ?? 'http://localhost:8081';

export function nativeOAuthSettings(issuer: string = IDENTITY_URL): OAuthSettings {
  return {
    issuer,
    clientId: NATIVE_CLIENT_ID,
    redirectUri: NATIVE_REDIRECT_URI,
    scopes: ['openid', 'profile'],
  };
}

/**
 * The phone's token session, or null on the web (the browser signs in through the BFF and its cookie) and wherever
 * no persistent keystore exists: a refresh token is never kept anywhere else.
 */
export function createNativeSignIn(): TokenSession | null {
  const oauth = createDefaultOAuth();
  const storage = createDefaultAdapters().secureStorage;
  if (!oauth.available || !storage.persistent) return null;
  return new TokenSession({ oauth, storage, settings: nativeOAuthSettings() });
}
