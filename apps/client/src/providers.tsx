import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { ReactNode } from 'react';
import { Platform, useColorScheme } from 'react-native';
import { Api, type Me } from './api/client';
import { getAnswerQueue } from './features/questionnaire/api/answerQueueInstance';
import { unregisterThisDevice } from './features/push/unregisterOnSignOut';
import { setOnline } from './features/connection/model/connectionStore';
import { clientInfo } from './features/update/model/clientInfo';
import { createNativeSignIn } from './features/auth/nativeSignIn';
import type { TokenSession } from './features/auth/model/tokenSession';
import { loadFlags } from './features/flags/api/loadFlags';
import { type PackUiMessages, packUiText } from './i18n/countryUi';
import { type Language, type MessageKey, errorText, translate } from './i18n/messages';
import { type Colors, palette } from './theme/tokens';
import { applyFocusRing } from './web/focusRing';

// ---- theme -------------------------------------------------------------------------------

const ThemeContext = createContext<Colors>(palette.light);
export const useColors = () => useContext(ThemeContext);

// ---- language ----------------------------------------------------------------------------

interface I18n {
  lang: Language;
  t: (key: MessageKey) => string;
  errorText: (code: string | undefined) => string;
  toggle: () => void;
  /** Shows the country wording of this jurisdiction's pack (CY18); the app starts with the default one's. */
  selectCountry: (country: string, taxYear: number) => void;
}
const I18nContext = createContext<I18n | null>(null);
export function useI18n(): I18n {
  const v = useContext(I18nContext);
  if (!v) throw new Error('I18n provider missing');
  return v;
}

// ---- session -----------------------------------------------------------------------------

type AuthState =
  | { status: 'loading' }
  | { status: 'signedOut' }
  | { status: 'signedIn'; me: Me }
  | { status: 'error' };

interface Auth {
  state: AuthState;
  api: Api;
  signIn: () => void;
  signOut: () => Promise<void>;
  reload: () => Promise<void>;
}
const AuthContext = createContext<Auth | null>(null);
export function useAuth(): Auth {
  const v = useContext(AuthContext);
  if (!v) throw new Error('Auth provider missing');
  return v;
}

// ---- client version ----------------------------------------------------------------------

const UpdateContext = createContext(false);
/** True once the BFF answered 426 `client_update_required`. */
export const useUpdateRequired = () => useContext(UpdateContext);

const BFF_URL = process.env.EXPO_PUBLIC_BFF_URL ?? 'http://localhost:8080';

/**
 * A phone opens identity's sign-in page in the system browser and keeps the tokens itself (G10); the browser goes to
 * the BFF, which redirects to the sign-in page and back.
 */
function startSignIn(
  native: TokenSession | null,
  api: Api,
  reload: () => Promise<void>,
  onError: () => void,
): void {
  if (native) {
    native
      .signIn()
      .then((signedIn) => (signedIn ? reload() : undefined))
      .catch(onError);
    return;
  }
  if (Platform.OS === 'web') window.location.assign(api.loginUrl);
}

/** Ends the session: a phone revokes its refresh token at identity and empties the keystore; the web ends the BFF session. */
async function endSession(native: TokenSession | null, api: Api): Promise<void> {
  await unregisterThisDevice(api); // before the session ends: the call needs it
  if (native) await native.signOut();
  else await api.signOut();
  await getAnswerQueue().clear(); // tax data must not stay on a shared device
}

export function Providers({ children }: { children: ReactNode }) {
  const scheme = useColorScheme();
  const colors = scheme === 'dark' ? palette.dark : palette.light;
  useEffect(() => applyFocusRing(colors.brand), [colors.brand]);

  const [lang, setLang] = useState<Language>('bg');
  // the country wording of the pack the person works in; empty until it is read, then the bundled words stand
  const [packUi, setPackUi] = useState<PackUiMessages | undefined>(undefined);
  const wording = useRef('');
  const [state, setState] = useState<AuthState>({ status: 'loading' });

  // Set when the BFF says this version is too old (426); the layout then shows the update screen.
  const [updateRequired, setUpdateRequired] = useState(false);
  // the phone's own sign-in (PKCE, refresh token in the keystore, G10); null on the web, which uses the BFF cookie
  const native = useMemo(() => createNativeSignIn(), []);
  const api = useMemo(
    () =>
      new Api({
        baseUrl: BFF_URL,
        clientInfo: clientInfo(),
        onUpdateRequired: () => setUpdateRequired(true),
        onConnection: setOnline,
        ...(native ? { bearer: native } : {}),
      }),
    [native],
  );

  const selectCountry = useCallback(
    (country: string, taxYear: number) => {
      const id = `${country}/${taxYear}`;
      if (wording.current === id) return;
      wording.current = id;
      api
        .packUi(country, taxYear)
        .then((ui) => setPackUi(ui.messages))
        .catch(() => {
          wording.current = '';
        });
    },
    [api],
  );
  const i18n = useMemo<I18n>(
    () => ({
      lang,
      t: (key) => packUiText(packUi, lang, key) ?? translate(lang, key),
      errorText: (code) => errorText(lang, code),
      toggle: () => setLang((l) => (l === 'bg' ? 'en' : 'bg')),
      selectCountry,
    }),
    [lang, packUi, selectCountry],
  );

  // False once the provider unmounts: answers that arrive later are dropped, not applied.
  const active = useRef(false);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);

  const reload = useCallback(async () => {
    try {
      const me = await api.me();
      if (active.current) setState(me ? { status: 'signedIn', me } : { status: 'signedOut' });
    } catch {
      if (active.current) setState({ status: 'error' });
    }
  }, [api]);

  useEffect(() => {
    void reload();
  }, [reload]);

  // Flag values depend on who is signed in, so they are fetched again when that changes.
  const flagUser = state.status === 'signedIn' ? state.me.id : state.status;
  useEffect(() => {
    if (flagUser !== 'loading') void loadFlags(api);
  }, [api, flagUser]);

  // The wording of the default jurisdiction, once the person is known; a failure keeps the bundled words.
  useEffect(() => {
    if (flagUser === 'loading' || flagUser === 'signedOut' || flagUser === 'error') return;
    api
      .jurisdictions()
      .then((j) => {
        if (j.default) selectCountry(j.default.country, j.default.taxYear);
      })
      .catch(() => undefined);
  }, [api, flagUser, selectCountry]);

  const auth = useMemo<Auth>(
    () => ({
      state,
      api,
      reload,
      signIn: () =>
        startSignIn(native, api, reload, () => active.current && setState({ status: 'error' })),
      signOut: async () => {
        await endSession(native, api);
        if (active.current) setState({ status: 'signedOut' });
      },
    }),
    [state, api, reload, native],
  );

  return (
    <ThemeContext.Provider value={colors}>
      <I18nContext.Provider value={i18n}>
        <UpdateContext.Provider value={updateRequired}>
          <AuthContext.Provider value={auth}>{children}</AuthContext.Provider>
        </UpdateContext.Provider>
      </I18nContext.Provider>
    </ThemeContext.Provider>
  );
}
