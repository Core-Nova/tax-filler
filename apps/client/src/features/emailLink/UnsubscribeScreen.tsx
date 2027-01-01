import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';
import { ApiError } from '../../api/client';
import { PrimaryButton, Screen, Text } from '../../components/ui';
import { useCopy } from '../../i18n/useCopy';
import { useAuth, useColors, useI18n } from '../../providers';
import '../../i18n/settingsCatalog';

/** What the link is for, as notification-service names it: the category only, never the account or an address. */
interface LinkState {
  category: 'reminders' | 'digest';
  subscribed: boolean;
}

type PageState =
  | { status: 'loading' }
  | { status: 'ready'; link: LinkState; sending: boolean }
  | { status: 'done'; link: LinkState; already: boolean }
  | { status: 'failed'; code: string };

const VIEW = '/api/v1/email/unsubscribe/view';
const STOP = '/api/v1/email/unsubscribe';

const failedWith = (e: unknown): PageState => ({
  status: 'failed',
  code: e instanceof ApiError ? e.code : 'generic',
});

/** Keeps the address (which holds the link token) out of every request the page makes. */
function useNoReferrer() {
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    const meta = document.createElement('meta');
    meta.name = 'referrer';
    meta.content = 'no-referrer';
    document.head.appendChild(meta);
    return () => {
      meta.remove();
    };
  }, []);
}

/** Reads what the link is for once when the page opens (changes nothing) and stops the mail on the button. */
function useUnsubscribeLink(token: string | undefined) {
  const { api } = useAuth();
  const [state, setState] = useState<PageState>(
    token ? { status: 'loading' } : { status: 'failed', code: 'invalid_token' },
  );
  const read = useRef(false);
  useEffect(() => {
    if (!token || read.current) return;
    read.current = true;
    api
      .request<LinkState>('POST', VIEW, { token })
      .then((link) => {
        setState(
          link.subscribed
            ? { status: 'ready', link, sending: false }
            : { status: 'done', link, already: true },
        );
      })
      .catch((e: unknown) => {
        setState(failedWith(e));
      });
  }, [api, token]);
  const stop = useCallback(() => {
    if (!token || state.status !== 'ready' || state.sending) return;
    setState({ ...state, sending: true });
    api
      .request<LinkState>('POST', STOP, { token })
      .then((link) => {
        setState({ status: 'done', link, already: false });
      })
      .catch((e: unknown) => {
        setState(failedWith(e));
      });
  }, [api, token, state]);
  return { state, stop };
}

/**
 * The page of the unsubscribe link in e-mail (U11, `/email/unsubscribe?token=...`): no account and no session, the
 * signed token is the proof. Opening it only names the category (a mail scanner that fetches the page changes
 * nothing); the mail stops when the person presses the button. Security and service mail is never affected.
 */
export function UnsubscribeScreen({ token }: Readonly<{ token: string | undefined }>) {
  const { t, errorText } = useI18n();
  const copyOf = useCopy();
  const colors = useColors();
  const { state, stop } = useUnsubscribeLink(token);
  useNoReferrer();
  const category =
    state.status === 'ready' || state.status === 'done'
      ? { category: t(`emailPrefs.${state.link.category}`) }
      : undefined;
  return (
    <Screen>
      <Text variant="title" accessibilityRole="header">
        {t('emailUnsub.title')}
      </Text>
      {state.status === 'loading' ? (
        <Text testID="unsub-loading">{t('emailUnsub.loading')}</Text>
      ) : null}
      {state.status === 'ready' ? (
        <>
          <Text testID="unsub-subscribed">{copyOf('emailUnsub.subscribed', category)}</Text>
          <PrimaryButton
            testID="unsub-stop"
            label={t('emailUnsub.stop')}
            loading={state.sending}
            onPress={stop}
          />
        </>
      ) : null}
      {state.status === 'done' ? (
        <Text testID="unsub-done" accessibilityRole="alert">
          {copyOf(state.already ? 'emailUnsub.alreadyOff' : 'emailUnsub.done', category)}
        </Text>
      ) : null}
      {state.status === 'failed' ? (
        <Text testID="unsub-failed" color={colors.error} accessibilityRole="alert">
          {state.code === 'not_found' ? t('emailUnsub.unavailable') : errorText(state.code)}
        </Text>
      ) : null}
      {state.status === 'ready' || state.status === 'done' ? (
        <Text testID="unsub-kept">{t('emailUnsub.kept')}</Text>
      ) : null}
    </Screen>
  );
}
