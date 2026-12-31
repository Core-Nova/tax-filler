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
import { QueryClientProvider, type QueryClient } from '@tanstack/react-query';
import { Appearance, Platform, useColorScheme } from 'react-native';
import { Api, ApiError, type Me } from './api/client';
import { BOOTSTRAP_KEY, storeBootstrap } from './api/query/bootstrap';
import { createQueryClient } from './api/query/queryClient';
import { jurisdictionsQuery } from './features/home/api/homeQueries';
import { getChatOutbox } from './features/chat/api/chatOutboxInstance';
import { getUploadQueue } from './features/documents/hooks/uploadQueueInstance';
import { getAnswerQueue } from './features/questionnaire/api/answerQueueInstance';
import { unregisterThisDevice } from './features/push/unregisterOnSignOut';
import { setOnline } from './features/connection/model/connectionStore';
import { clientInfo } from './features/update/model/clientInfo';
import { createNativeSignIn } from './features/auth/nativeSignIn';
import type { TokenSession } from './features/auth/model/tokenSession';
import { loadFlags } from './features/flags/api/loadFlags';
import { setRemoteFlags } from './features/flags/model/flagStore';
import { type PackUiMessages, packUiText } from './i18n/countryUi';
import { type Language, type MessageKey, errorText, translate } from './i18n/messages';
import { type ColorScheme, type Colors, palette } from './theme/tokens';
import { type ThemeMode, resolveScheme } from './theme/themeMode';
import { loadThemeMode, saveThemeMode } from './theme/themePreference';
import { applyColorScheme } from './web/colorScheme';
import { applyFocusRing } from './web/focusRing';
import { applyDocumentLanguage } from './web/documentLanguage';
import { AnnouncerProvider } from './components/announcer';

/** The person signed in, or null. */

// ---- theme -------------------------------------------------------------------------------

interface Theme {
  colors: Colors;
  /** The scheme in use now: the person's choice, or the device's. */
  scheme: ColorScheme;
  /** The person's choice (System, Light or Dark). */
  mode: ThemeMode;
  setMode: (mode: ThemeMode) => void;
}
const ThemeContext = createContext<Theme>({
  colors: palette.light,
  scheme: 'light',
  mode: 'system',
  setMode: () => undefined,
});
export const useColors = () => useContext(ThemeContext).colors;
/** The scheme, the person's choice and the way to change it; every colour read through `useColors` follows at once. */
export const useTheme = () => useContext(ThemeContext);

/**
 * Follows the device's setting unless the person chose Light or Dark; the choice is kept in the app's storage. The phone's own
 * parts (keyboard, system dialogs) and the browser's (scrollbars, form controls) are told the scheme as well.
 */
function useThemeState(): Theme {
  const system = useColorScheme();
  const [mode, setModeState] = useState<ThemeMode>('system');
  const chosen = useRef(false);
  useEffect(() => {
    void loadThemeMode().then((saved) => {
      if (!chosen.current) setModeState(saved);
    });
  }, []);
  const scheme = resolveScheme(mode, system);
  const colors = palette[scheme];
  useEffect(() => {
    if (Platform.OS !== 'web') Appearance.setColorScheme(mode === 'system' ? 'unspecified' : mode);
    applyColorScheme(scheme, colors.background);
    applyFocusRing(colors.brand);
  }, [mode, scheme, colors.background, colors.brand]);
  const setMode = useCallback((next: ThemeMode) => {
    chosen.current = true;
    setModeState(next);
    void saveThemeMode(next);
  }, []);
  return useMemo(() => ({ colors, scheme, mode, setMode }), [colors, scheme, mode, setMode]);
}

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
  /** `returnTo` (web): the page to come back to after signing in, for a link that needs an account. */
  signIn: (returnTo?: { confirmation: string }) => void;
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
  lang: Language,
  reload: () => Promise<void>,
  { onError, confirmation }: { onError: () => void; confirmation?: string },
): void {
  // the sign-in page opens in the app's language (OIDC ui_locales)
  if (native) {
    native
      .signIn(lang)
      .then((signedIn) => (signedIn ? reload() : undefined))
      .catch(onError);
    return;
  }
  if (Platform.OS === 'web') window.location.assign(api.loginUrl(lang, confirmation));
}

/** Ends the session: a phone revokes its refresh token at identity and empties the keystore; the web ends the BFF session. */
async function endSession(
  native: TokenSession | null,
  api: Api,
  queries: QueryClient,
): Promise<void> {
  await unregisterThisDevice(api); // before the session ends: the call needs it
  if (native) await native.signOut();
  else await api.signOut();
  await getAnswerQueue().clear(); // tax data must not stay on a shared device
  await getChatOutbox().clear(); // nor chat messages not yet sent (AF15)
  await getUploadQueue().forget(); // nor the names of files waiting to upload (MB06)
  queries.clear(); // nor what the queries kept in memory
}

/**
 * What was loaded for one person (or for the client they act for) is never shown to another: the query cache is dropped
 * when that changes. Only a person's own data is dropped; before the first answer nothing of anyone's is cached yet.
 */
function useDropCacheOnPersonChange(queries: QueryClient, state: AuthState): void {
  const scope =
    state.status === 'signedIn'
      ? `${state.me.id}:${state.me.acting?.clientUserId ?? ''}`
      : state.status;
  const last = useRef(scope);
  useEffect(() => {
    // the bootstrap answer was fetched for the new person (it is what changed the scope): it stays
    if (last.current.includes(':') && last.current !== scope)
      queries.removeQueries({ predicate: (q) => q.queryKey[0] !== BOOTSTRAP_KEY[0] });
    last.current = scope;
  }, [scope, queries]);
}

/** The wording of the default jurisdiction, once the person is known; a failure keeps the bundled words. */
function useDefaultJurisdiction(
  api: Api,
  queries: QueryClient,
  flagUser: string,
  selectCountry: (country: string, taxYear: number) => void,
): void {
  useEffect(() => {
    if (flagUser === 'loading' || flagUser === 'signedOut' || flagUser === 'error') return;
    queries
      .fetchQuery(jurisdictionsQuery(api))
      .then((j) => {
        if (j.default) selectCountry(j.default.country, j.default.taxYear);
      })
      .catch(() => undefined);
  }, [api, queries, flagUser, selectCountry]);
}

/**
 * Who is signed in, from the one bootstrap call (GQ06): the flags and the firm and portal answers go to where their
 * screens read them, so the entry gates do not ask again. A BFF without the route (404) or a bootstrap that cannot
 * name the person falls back to `GET /api/v1/me`. Null: nobody is signed in.
 */
async function loadSession(
  api: Api,
  queries: QueryClient,
  flagsFrom: { current: string },
): Promise<Me | null> {
  let answer;
  try {
    answer = await api.bootstrap();
  } catch (e) {
    if (e instanceof ApiError && (e.status === 404 || e.status === 405)) return api.me();
    throw e;
  }
  if (!answer) return null;
  if (answer.me.status !== 'ok' || !answer.me.value) return api.me();
  storeBootstrap(queries, answer);
  if (answer.flags.status === 'ok' && answer.flags.value) {
    setRemoteFlags(answer.flags.value.flags);
    flagsFrom.current = answer.me.value.id;
  }
  return answer.me.value;
}

/** Loads the flags for this caller unless the bootstrap answer (GQ06) carried them: nobody signed in, or a part that failed. */
function useFlagsFor(api: Api, flagUser: string, flagsFrom: { current: string }): void {
  useEffect(() => {
    if (flagUser === 'loading') return;
    if (flagsFrom.current === flagUser) return;
    flagsFrom.current = '';
    void loadFlags(api);
  }, [api, flagUser, flagsFrom]);
}

export function Providers({ children }: { children: ReactNode }) {
  const theme = useThemeState();

  // one cache of server answers for the whole app; never shared between two Providers (tests render many)
  const [queries] = useState(() => createQueryClient(Platform.OS === 'web'));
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

  // the page language follows the chosen language (AF47): screen readers pick their voice from <html lang>
  useEffect(() => applyDocumentLanguage(lang), [lang]);

  // False once the provider unmounts: answers that arrive later are dropped, not applied.
  const active = useRef(false);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);

  // the user id whose flag values came with the bootstrap answer; those are not asked for again
  const flagsFrom = useRef('');
  const reload = useCallback(async () => {
    try {
      const me = await loadSession(api, queries, flagsFrom);
      if (active.current) setState(me ? { status: 'signedIn', me } : { status: 'signedOut' });
    } catch {
      if (active.current) setState({ status: 'error' });
    }
  }, [api, queries]);

  useEffect(() => {
    void reload();
  }, [reload]);

  useDropCacheOnPersonChange(queries, state);

  // Flag values depend on who is signed in, so they are fetched again when that changes.
  const flagUser = state.status === 'signedIn' ? state.me.id : state.status;
  useFlagsFor(api, flagUser, flagsFrom);

  useDefaultJurisdiction(api, queries, flagUser, selectCountry);

  const signInFailed = useCallback(() => active.current && setState({ status: 'error' }), []);
  const auth = useMemo<Auth>(
    () => ({
      state,
      api,
      reload,
      signIn: (returnTo) =>
        startSignIn(native, api, lang, reload, { onError: signInFailed, ...returnTo }),
      signOut: async () => {
        await endSession(native, api, queries);
        if (active.current) setState({ status: 'signedOut' });
      },
    }),
    [state, api, reload, native, queries, lang, signInFailed],
  );

  return (
    <QueryClientProvider client={queries}>
      <ThemeContext.Provider value={theme}>
        <I18nContext.Provider value={i18n}>
          <UpdateContext.Provider value={updateRequired}>
            <AuthContext.Provider value={auth}>
              <AnnouncerProvider>{children}</AnnouncerProvider>
            </AuthContext.Provider>
          </UpdateContext.Provider>
        </I18nContext.Provider>
      </ThemeContext.Provider>
    </QueryClientProvider>
  );
}
