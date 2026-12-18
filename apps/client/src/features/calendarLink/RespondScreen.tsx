import { useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';
import { ApiError } from '../../api/client';
import { Screen, Text } from '../../components/ui';
import { useAuth, useColors, useI18n } from '../../providers';

type Result =
  { status: 'working' } | { status: 'done'; response: string } | { status: 'failed'; code: string };

/** Keeps the address (which holds the link token) out of every request the page makes. */
function useNoReferrer() {
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    const meta = document.createElement('meta');
    meta.name = 'referrer';
    meta.content = 'no-referrer';
    document.head.appendChild(meta);
    return () => meta.remove();
  }, []);
}

/**
 * The page of the accept and decline links in a meeting invitation (AF16, `/calendar/respond?token=...`): no account
 * and no session, the signed token is the proof. It sends the token once when the page opens (a mail scanner that only
 * fetches the address records nothing) and says what was recorded or why not.
 */
export function RespondScreen({ token }: { token: string | undefined }) {
  const { api } = useAuth();
  const { t, errorText } = useI18n();
  const colors = useColors();
  const [result, setResult] = useState<Result>(
    token ? { status: 'working' } : { status: 'failed', code: 'link_invalid' },
  );
  const sent = useRef(false);
  useNoReferrer();
  useEffect(() => {
    if (!token || sent.current) return;
    sent.current = true;
    api
      .request<{ meetingId: string; response: string }>('POST', '/api/v1/calendar/rsvp', { token })
      .then((answer) => setResult({ status: 'done', response: answer.response }))
      .catch((e: unknown) =>
        setResult({ status: 'failed', code: e instanceof ApiError ? e.code : 'generic' }),
      );
  }, [api, token]);
  return (
    <Screen>
      <Text variant="title" accessibilityRole="header">
        {t('firm.cal.respond.title')}
      </Text>
      {result.status === 'working' ? (
        <Text testID="respond-working">{t('firm.cal.respond.working')}</Text>
      ) : null}
      {result.status === 'done' ? (
        <Text testID="respond-done">
          {t(`firm.cal.respond.${result.response}` as 'firm.cal.respond.accepted')}
        </Text>
      ) : null}
      {result.status === 'failed' ? (
        <Text testID="respond-failed" color={colors.error} accessibilityRole="alert">
          {errorText(result.code)}
        </Text>
      ) : null}
    </Screen>
  );
}
