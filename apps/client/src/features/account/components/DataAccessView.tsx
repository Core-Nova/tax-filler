import { ActivityIndicator, ScrollView, View } from 'react-native';
import { Card, LinkButton, Screen, SecondaryButton, Text } from '../../../components/ui';
import { fill } from '../../../documents/logic';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import type { DataAccessState } from '../hooks/useDataAccess';
import { type DataAccessEntry, didOf, whatOf, whoOf } from '../model/dataAccess';
import { formatWhen } from '../model/format';

function AccessItem({ entry }: { entry: DataAccessEntry }) {
  const { t, lang } = useI18n();
  const colors = useColors();
  const who = whoOf(entry);
  const name = fill(t(who.key), { name: who.name ?? '' });
  const did = fill(t(didOf(entry)), { what: t(whatOf(entry)) });
  return (
    <Card>
      <View testID={`access-${entry.decisionId}`} style={{ gap: space.xs }}>
        <Text variant="answer">{`${name} ${did}`}</Text>
        <Text variant="caption" color={colors.textSecondary}>
          {formatWhen(entry.time, lang)}
        </Text>
        {entry.result === 'deny' ? (
          <Text
            variant="label"
            color={colors.error}
            accessibilityRole="alert"
            testID={`access-refused-${entry.decisionId}`}
          >
            {t('account.access.refused')}
          </Text>
        ) : null}
        <Text variant="caption" color={colors.textSecondary}>
          {fill(t('account.access.actorId'), { id: entry.actor.id })}
        </Text>
      </View>
    </Card>
  );
}

export interface DataAccessViewProps {
  state: DataAccessState;
  onRetry: () => void;
  onMore: () => void;
  onBack: () => void;
}

/** "Who saw my data" (PV09): who else opened or changed the person's data. Separate from the route so a test can render it. */
export function DataAccessView({ state, onRetry, onMore, onBack }: DataAccessViewProps) {
  const { t } = useI18n();
  const colors = useColors();
  return (
    <Screen
      footer={<LinkButton testID="access-back" label={t('account.access.back')} onPress={onBack} />}
    >
      <ScrollView contentContainerStyle={{ gap: space.md, paddingBottom: space.xl }}>
        <Text variant="question" accessibilityRole="header" testID="access-title">
          {t('account.access.title')}
        </Text>
        <Text>{t('account.access.intro')}</Text>
        {state.status === 'loading' ? (
          <ActivityIndicator color={colors.brand} accessibilityLabel={t('common.loading')} />
        ) : null}
        {state.status === 'error' ? (
          <>
            <Text color={colors.error} accessibilityRole="alert" testID="access-error">
              {t('account.access.loadFailed')}
            </Text>
            <LinkButton testID="access-retry" label={t('common.tryAgain')} onPress={onRetry} />
          </>
        ) : null}
        {state.status === 'ready' && state.rows.length === 0 ? (
          <Text color={colors.textSecondary} testID="access-empty">
            {t('account.access.empty')}
          </Text>
        ) : null}
        {state.status === 'ready'
          ? state.rows.map((entry) => <AccessItem key={entry.decisionId} entry={entry} />)
          : null}
        {state.status === 'ready' && state.next !== null ? (
          <SecondaryButton
            testID="access-more"
            label={t('account.access.more')}
            onPress={state.loadingMore ? () => undefined : onMore}
          />
        ) : null}
      </ScrollView>
    </Screen>
  );
}
