import { View } from 'react-native';
import { PrimaryButton, Screen, Text } from '../../../components/ui';
import type { Step } from '../../../interview/types';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import { useFlag } from '../../flags/useFlag';
import { MaraAvatar } from '../../guide/components/MaraAvatar';
import { StageProgress } from './StageProgress';

/** All questions answered: Mara closes the section and the way on is one button. */
export function SectionDoneScreen({ step, onContinue }: { step: Step; onContinue: () => void }) {
  const colors = useColors();
  const { t } = useI18n();
  const guideOn = useFlag('questionnaire.guide');
  return (
    <Screen
      footer={
        <PrimaryButton testID="done-continue" label={t('common.continue')} onPress={onContinue} />
      }
    >
      <View style={{ gap: space.lg, alignItems: 'center' }}>
        {guideOn ? <MaraAvatar size={96} testID="done-avatar" /> : null}
        {guideOn ? (
          <Text
            variant="body"
            color={colors.textSecondary}
            style={{ textAlign: 'center' }}
            testID="guide-line"
          >
            {t('guide.doneLine')}
          </Text>
        ) : null}
        <Text
          variant="question"
          accessibilityRole="header"
          style={{ textAlign: 'center' }}
          testID="section-done"
        >
          {t('interview.doneTitle')}
        </Text>
        <Text color={colors.textSecondary} style={{ textAlign: 'center' }}>
          {t('interview.doneBody')}
        </Text>
      </View>
      <StageProgress progress={step.progress} stageText="" showAvatar={false} />
    </Screen>
  );
}
