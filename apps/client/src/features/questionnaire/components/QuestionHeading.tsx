import { useState } from 'react';
import { View, useWindowDimensions } from 'react-native';
import { Card, LinkButton, Text } from '../../../components/ui';
import { localText } from '../../../interview/logic';
import type { Question } from '../../../interview/types';
import { useColors, useI18n } from '../../../providers';
import { breakpoints, space } from '../../../theme/tokens';
import { MaraAvatar } from '../../guide/components/MaraAvatar';

/**
 * What stands above the answers: Mara (56) with her line when the guide is on, the question in
 * the serif heading, and the "Why do we ask?" link that opens the explanation in place.
 * The question is the only level-1 heading on the screen.
 */
export function QuestionHeading({
  question,
  guideLine,
  showAvatar,
}: {
  question: Question;
  /** The guide's line; empty or absent shows nothing. */
  guideLine?: string;
  showAvatar: boolean;
}) {
  const colors = useColors();
  const { lang, t } = useI18n();
  const { width } = useWindowDimensions();
  const [helpOpen, setHelpOpen] = useState(false);
  const help = localText(question.help, lang);
  const variant = width >= breakpoints.desktop ? 'questionLarge' : 'question';
  return (
    <View style={{ gap: space.lg, alignItems: 'center' }}>
      {showAvatar ? <MaraAvatar size={56} testID="guide-avatar" /> : null}
      {guideLine ? (
        <Text
          variant="body"
          color={colors.textSecondary}
          style={{ textAlign: 'center' }}
          testID="guide-line"
        >
          {guideLine}
        </Text>
      ) : null}
      <Text
        variant={variant}
        accessibilityRole="header"
        style={{ textAlign: 'center' }}
        testID="question-text"
      >
        {localText(question.text, lang)}
      </Text>
      {help ? (
        <View style={{ gap: space.sm, alignSelf: 'stretch', alignItems: 'center' }}>
          <LinkButton
            testID="help-link"
            label={helpOpen ? t('interview.helpHide') : t('interview.help')}
            onPress={() => setHelpOpen((o) => !o)}
          />
          {helpOpen ? (
            <View style={{ alignSelf: 'stretch' }}>
              <Card>
                <Text testID="help-text">{help}</Text>
              </Card>
            </View>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}
