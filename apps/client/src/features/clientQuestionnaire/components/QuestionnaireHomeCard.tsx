import { useRouter } from 'expo-router';
import { View } from 'react-native';
import { Card, PrimaryButton, Text } from '../../../components/ui';
import { useColors } from '../../../providers';
import { useCopy } from '../../../i18n/useCopy';
import { toHref } from '../../../platform';
import { space } from '../../../theme/tokens';
import { useFlag } from '../../flags/useFlag';
import { QUESTIONNAIRE_PATH } from '../model/questionnaire';

/** The portal Home's "Answer the questionnaire" card (AF57); not shown while the flag `portal.questionnaire` is off. */
export function QuestionnaireHomeCard() {
  const on = useFlag('portal.questionnaire');
  const router = useRouter();
  const copyOf = useCopy();
  const colors = useColors();
  if (!on) return null;
  return (
    <Card>
      <View style={{ gap: space.sm }} testID="questionnaire-home">
        <Text variant="answer" accessibilityRole="header" aria-level={2}>
          {copyOf('portal.q.home.title')}
        </Text>
        <Text color={colors.textSecondary}>{copyOf('portal.q.home.text')}</Text>
        <PrimaryButton
          testID="questionnaire-home-open"
          label={copyOf('portal.q.home.open')}
          onPress={() => {
            router.push(toHref(QUESTIONNAIRE_PATH));
          }}
        />
      </View>
    </Card>
  );
}
