/**
 * What the WEB build keeps in the browser: the one list the cookie settings (`StorageList`) are built from and the test
 * `storageInventory.test.ts` checks against the source. Add an entry here in the same change that adds a key or a
 * cookie; the test fails otherwise. Texts are `cookies.storage.<id>.purpose` / `.lifetime` in cookieConsentMessages.ts
 * (still to be reviewed by a lawyer, V12).
 *
 * Not listed on purpose: values held only in memory (sign-in token, queued offline answers; they vanish on reload) and
 * the keystore storage of the phone apps.
 */
export type StorageKind = 'local' | 'cookie';
export type StorageSetter = 'client' | 'server';

export interface StorageEntry {
  /** Part of the message keys. */
  id: string;
  /** Every name the entry can have: a localStorage key or a cookie name (`__Host-` form behind TLS, plain in dev). */
  names: readonly string[];
  kind: StorageKind;
  /** `client`: the web app writes it itself. `server`: sent by the BFF or the identity pages (Set-Cookie). */
  setBy: StorageSetter;
  /** Needed for the app to work (`necessary`) or kept because you chose something (`preference`). */
  category: 'necessary' | 'preference';
}

export const STORAGE_INVENTORY: readonly StorageEntry[] = [
  {
    id: 'consent',
    names: ['tf_cookie_consent'],
    kind: 'local',
    setBy: 'client',
    category: 'necessary',
  },
  { id: 'theme', names: ['tf.theme.mode'], kind: 'local', setBy: 'client', category: 'preference' },
  {
    id: 'portal',
    names: ['tf.portal.entity'],
    kind: 'local',
    setBy: 'client',
    category: 'preference',
  },
  {
    id: 'session',
    names: ['__Host-tf_session', 'tf_session'],
    kind: 'cookie',
    setBy: 'server',
    category: 'necessary',
  },
  { id: 'login', names: ['tf_login'], kind: 'cookie', setBy: 'server', category: 'necessary' },
  {
    id: 'approval',
    names: ['tf_apl'],
    kind: 'cookie',
    setBy: 'server',
    category: 'necessary',
  },
  {
    id: 'identity',
    names: ['identity_session', '__Host-identity'],
    kind: 'cookie',
    setBy: 'server',
    category: 'necessary',
  },
];
