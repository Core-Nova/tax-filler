import { View } from 'react-native';
import { Text } from '../../../components/ui';
import { progressPercent } from '../../../interview/logic';
import { useColors, useI18n } from '../../../providers';
import { radius, size, space } from '../../../theme/tokens';
import { MaraAvatar } from '../../guide/components/MaraAvatar';

/**
 * Progress bar (8 high, Indigo on Mist) with Mara's small avatar at its right end, and the
 * stage name with its position under it ("Доходи · 2 от 5").
 */
export function StageProgress({
  progress,
  stageText,
  showAvatar,
}: {
  progress: { answered: number; total: number };
  stageText: string;
  showAvatar: boolean;
}) {
  const colors = useColors();
  const { t } = useI18n();
  const pct = progressPercent(progress);
  return (
    <View style={{ gap: space.sm }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
        <View
          accessible
          accessibilityRole="progressbar"
          accessibilityLabel={`${t('interview.progress')}: ${progress.answered} ${t('interview.optionCount')} ${progress.total}`}
          accessibilityValue={{ min: 0, max: progress.total, now: progress.answered }}
          style={{
            flex: 1,
            height: size.progressBar,
            borderRadius: radius.pill,
            backgroundColor: colors.border,
            overflow: 'hidden',
          }}
        >
          <View
            style={{
              height: size.progressBar,
              width: `${pct}%`,
              borderRadius: radius.pill,
              backgroundColor: colors.brand,
            }}
          />
        </View>
        {showAvatar ? <MaraAvatar size={28} /> : null}
      </View>
      {stageText ? (
        <Text variant="caption" color={colors.textSecondary} testID="stage-name">
          {stageText}
        </Text>
      ) : null}
    </View>
  );
}
