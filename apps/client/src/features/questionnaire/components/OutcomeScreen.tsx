import { View } from 'react-native';
import { LinkButton, PrimaryButton, Screen, Text } from '../../../components/ui';
import { backTarget, localText } from '../../../interview/logic';
import type { Outcome, Step } from '../../../interview/types';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';

/**
 * End of the interview with a message instead of more questions ("you do not need to file").
 * The title and text come from the server's outcome; the client only draws them and never
 * decides which outcome applies.
 */
export function OutcomeScreen({
  step,
  outcome,
  onGoBack,
  onHome,
}: {
  step: Pick<Step, 'previous'>;
  outcome: Outcome;
  onGoBack: () => void;
  onHome: () => void;
}) {
  const colors = useColors();
  const { t, lang } = useI18n();
  return (
    <Screen
      footer={
        <>
          <PrimaryButton testID="outcome-home" label={t('interview.home')} onPress={onHome} />
          {backTarget(step) !== undefined ? (
            <LinkButton
              testID="back"
              label={`‹ ${t('common.back')}`}
              accessibilityLabel={t('common.back')}
              color={colors.textSecondary}
              onPress={onGoBack}
            />
          ) : null}
        </>
      }
    >
      <View style={{ gap: space.lg }}>
        <Text variant="question" accessibilityRole="header" testID="outcome-title">
          {localText(outcome.title, lang)}
        </Text>
        <Text testID="outcome-text">{localText(outcome.text, lang)}</Text>
        {outcome.verify ? (
          <Text variant="body" color={colors.textSecondary} testID="outcome-verify">
            {t('interview.outcomeNotAdvice')}
          </Text>
        ) : null}
      </View>
    </Screen>
  );
}
