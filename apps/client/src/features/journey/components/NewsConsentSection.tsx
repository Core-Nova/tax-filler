import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { Card, SecondaryButton, Text } from '../../../components/ui';
import { useLoad } from '../../../api/query/useLoad';
import { formatDate } from '../../../i18n/dates';
import { useCopy } from '../../../i18n/useCopy';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import { useFlag } from '../../flags/useFlag';
import { usePortal } from '../../portal';
import { useJourneyApi, type NewsConsent, type NewsDecision } from '../api/journeyApi';

function Decided({
  consent,
  busy,
  onDecide,
}: Readonly<{ consent: NewsConsent; busy: boolean; onDecide: (d: NewsDecision) => void }>) {
  const copyOf = useCopy();
  const { lang } = useI18n();
  const given = consent.decision === 'given';
  const next: NewsDecision = given ? 'withdrawn' : 'given';
  return (
    <View style={{ gap: space.sm }}>
      <Text testID="news-state" aria-live="polite">
        {copyOf(given ? 'portal.news.given' : 'portal.news.notGiven', {
          date: consent.decidedAt ? formatDate(consent.decidedAt, lang) : '',
        })}
      </Text>
      <SecondaryButton
        testID="news-change"
        label={copyOf(given ? 'portal.news.withdraw' : 'portal.news.give')}
        disabled={busy}
        onPress={() => {
          onDecide(next);
        }}
      />
    </View>
  );
}

function NewsConsentCard() {
  const api = useJourneyApi();
  const { client } = usePortal();
  const copyOf = useCopy();
  const colors = useColors();
  const { state } = useLoad(() => api.newsConsent(client), client ?? '');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [saved, setSaved] = useState<NewsConsent | null>(null);
  const decide = useCallback(
    async (decision: NewsDecision) => {
      setBusy(true);
      setFailed(false);
      try {
        setSaved(await api.decideNews(decision, client));
      } catch {
        setFailed(true);
      } finally {
        setBusy(false);
      }
    },
    [api, client],
  );
  // a failed read (the firm has no sign-up page: 404) shows nothing, like the other optional cards
  if (state.status !== 'ready') return null;
  return (
    <Card>
      <View style={{ gap: space.sm }} testID="news-consent">
        <Text variant="answer" accessibilityRole="header" aria-level={2}>
          {copyOf('portal.news.title')}
        </Text>
        <Text color={colors.textSecondary}>{copyOf('portal.news.text')}</Text>
        <Decided consent={saved ?? state.data} busy={busy} onDecide={(d) => void decide(d)} />
        {failed ? (
          <Text testID="news-error" color={colors.error} accessibilityRole="alert">
            {copyOf('portal.news.failed')}
          </Text>
        ) : null}
      </View>
    </Card>
  );
}

/** News consent on the portal account (AF56, AF59): her last decision on the firm's news, and the other choice. */
export function NewsConsentSection() {
  const on = useFlag('portal.journey');
  return on ? <NewsConsentCard /> : null;
}
