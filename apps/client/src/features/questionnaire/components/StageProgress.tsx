import type { Ref } from 'react';
import { View } from 'react-native';
import { type TapRef, Tap, Text } from '../../../components/ui';
import { progressPercent } from '../../../interview/logic';
import { useColors, useI18n } from '../../../providers';
import { radius, size, space } from '../../../theme/tokens';
import { MaraAvatar } from '../../guide/components/MaraAvatar';

/**
 * Progress bar (8 high, Indigo on Mist) with Mara's small avatar at its right end, and the
 * stage name with its position under it ("Доходи · 2 от 5"). On a tablet the stage name is a
 * button (`stageButton`) that opens the stage list as a drawer.
 */
export function StageProgress({
  progress,
  stageText,
  showAvatar,
  stageButton,
}: {
  progress: { answered: number; total: number };
  stageText: string;
  showAvatar: boolean;
  stageButton?: {
    onPress: () => void;
    opened: boolean;
    openerRef: Ref<TapRef>;
  };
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
      {stageText && stageButton ? (
        <Tap
          ref={stageButton.openerRef}
          testID="stage-name"
          accessibilityRole="button"
          accessibilityLabel={`${stageText}. ${t('frame.stagesOpen')}`}
          accessibilityState={{ expanded: stageButton.opened }}
          aria-haspopup="dialog"
          onPress={stageButton.onPress}
          style={{ alignSelf: 'flex-start', justifyContent: 'center' }}
        >
          <Text variant="caption" color={colors.brand}>
            {`${stageText} ▾`}
          </Text>
        </Tap>
      ) : stageText ? (
        <Text variant="caption" color={colors.textSecondary} testID="stage-name">
          {stageText}
        </Text>
      ) : null}
    </View>
  );
}
