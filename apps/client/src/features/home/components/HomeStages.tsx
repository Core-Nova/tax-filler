import { View } from 'react-native';
import { Card, Text } from '../../../components/ui';
import type { MessageKey } from '../../../i18n/messages';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import type { HomeData, StageState } from '../model/home';

/** State is never colour alone: a mark and words go with it. */
const MARK: Record<StageState, string> = { done: '✓', in_progress: '…', not_started: '○' };

/** The five stages of the return with where each stands. Names and states come from the BFF's ids. */
export function HomeStages({ stages }: { stages: HomeData['stages'] }) {
  const colors = useColors();
  const { t } = useI18n();
  return (
    <Card>
      <Text variant="label" color={colors.textSecondary} accessibilityRole="header" aria-level={2}>
        {t('home.stages')}
      </Text>
      <View accessibilityRole="list" style={{ gap: space.sm }}>
        {stages.map((s) => (
          <View
            key={s.id}
            testID={`stage-${s.id}`}
            accessibilityRole="listitem"
            style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}
          >
            <Text
              variant="answer"
              color={s.state === 'done' ? colors.success : colors.textSecondary}
              testID={`stage-mark-${s.id}`}
            >
              {MARK[s.state]}
            </Text>
            <View style={{ flex: 1 }}>
              <Text variant="body">{t(`home.stage.${s.id}` as MessageKey)}</Text>
            </View>
            <Text variant="caption" color={colors.textSecondary} testID={`stage-state-${s.id}`}>
              {t(`home.state.${s.state}` as MessageKey)}
            </Text>
          </View>
        ))}
      </View>
    </Card>
  );
}
