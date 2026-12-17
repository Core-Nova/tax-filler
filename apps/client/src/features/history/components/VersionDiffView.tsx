import type { AnswerDiff, FormRowDiff, VersionComparison } from '@taxfiller/api-types';
import { ActivityIndicator, View } from 'react-native';
import { Card, LinkButton, Text } from '../../../components/ui';
import { fill } from '../../../documents/logic';
import type { MessageKey } from '../../../i18n/messages';
import { localText } from '../../../interview/logic';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import type { CompareState } from '../hooks/useHistory';
import { answerText } from '../model/history';

function ChangeLine({ before, after }: { before: string; after: string }) {
  const colors = useColors();
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xs }}>
      <Text color={colors.textSecondary} style={{ textDecorationLine: 'line-through' }}>
        {before}
      </Text>
      <Text>→</Text>
      <Text variant="answer">{after}</Text>
    </View>
  );
}

function AnswerItem({ diff }: { diff: AnswerDiff }) {
  const { t } = useI18n();
  const colors = useColors();
  return (
    <View testID={`diff-answer-${diff.key}`} style={{ gap: space.xs }}>
      <Text variant="label">{diff.key}</Text>
      <Text variant="caption" color={colors.textSecondary}>
        {t(`history.change.${diff.change}` as MessageKey)}
      </Text>
      <ChangeLine
        before={answerText(diff.before, t('history.yes'), t('history.no'))}
        after={answerText(diff.after, t('history.yes'), t('history.no'))}
      />
    </View>
  );
}

function RowItem({ diff }: { diff: FormRowDiff }) {
  const { t, lang } = useI18n();
  const colors = useColors();
  return (
    <View testID={`diff-row-${diff.code}`} style={{ gap: space.xs }}>
      <Text variant="label">{localText(diff.label, lang) || diff.code}</Text>
      <Text variant="caption" color={colors.textSecondary}>
        {t(`history.change.${diff.change}` as MessageKey)}
      </Text>
      <ChangeLine before={diff.before ?? '—'} after={diff.after ?? '—'} />
    </View>
  );
}

function FormRows({ data }: { data: VersionComparison }) {
  const { t } = useI18n();
  const colors = useColors();
  if (!data.formRows) {
    return (
      <Text color={colors.textSecondary} testID="diff-rows-unavailable">
        {fill(t('history.noComputation'), { versions: data.versionsWithoutComputation.join(', ') })}
      </Text>
    );
  }
  if (data.formRows.length === 0) {
    return (
      <Text color={colors.textSecondary} testID="diff-rows-none">
        {t('history.noRowChanges')}
      </Text>
    );
  }
  return (
    <>
      {data.formRows.map((row) => (
        <RowItem key={row.code} diff={row} />
      ))}
    </>
  );
}

/** The answers and form rows that differ between the two picked versions (PV19). */
export function VersionDiffView({ state, onRetry }: { state: CompareState; onRetry: () => void }) {
  const { t } = useI18n();
  const colors = useColors();
  if (state.status === 'idle') {
    return <Text color={colors.textSecondary}>{t('history.pickTwo')}</Text>;
  }
  if (state.status === 'loading') {
    return <ActivityIndicator color={colors.brand} accessibilityLabel={t('common.loading')} />;
  }
  if (state.status === 'error') {
    return (
      <>
        <Text color={colors.error} accessibilityRole="alert" testID="diff-error">
          {t('history.compareFailed')}
        </Text>
        <LinkButton testID="diff-retry" label={t('common.tryAgain')} onPress={onRetry} />
      </>
    );
  }
  const { data } = state;
  return (
    <Card>
      <View testID="diff" style={{ gap: space.md }}>
        <Text variant="question" accessibilityRole="header" testID="diff-title">
          {fill(t('history.compareTitle'), { from: data.from, to: data.to })}
        </Text>
        <Text variant="label">{t('history.answers')}</Text>
        {data.answers.length === 0 ? (
          <Text color={colors.textSecondary} testID="diff-answers-none">
            {t('history.noAnswerChanges')}
          </Text>
        ) : (
          data.answers.map((a) => <AnswerItem key={a.key} diff={a} />)
        )}
        <Text variant="label">{t('history.formRows')}</Text>
        <FormRows data={data} />
      </View>
    </Card>
  );
}
