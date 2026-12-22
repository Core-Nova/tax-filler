import { useState } from 'react';
import { View } from 'react-native';
import { useContentWidth } from '../../../components/contentWidth';
import { useFrameMode } from '../hooks/useFrameMode';
import { LinkButton, Text } from '../../../components/ui';
import { localText } from '../../../interview/logic';
import type { Question } from '../../../interview/types';
import { useColors, useI18n } from '../../../providers';
import { breakpoints, space } from '../../../theme/tokens';
import { MaraAvatar } from '../../guide/components/MaraAvatar';
import { HelpSheet } from './HelpSheet';

/**
 * What stands above the answers: Mara (56) with her line when the guide is on, the question in
 * the serif heading, and the "Why do we ask?" link that opens the explanation in place.
 * The question is the only level-1 heading on the screen. On a desktop the explanation is in the
 * side panel, so the link and the sheet are not shown.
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
  const width = useContentWidth();
  const [helpOpen, setHelpOpen] = useState(false);
  const helpInPanel = useFrameMode() === 'desktop';
  const help = helpInPanel ? '' : localText(question.help, lang);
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
        <View style={{ alignSelf: 'stretch', alignItems: 'center' }}>
          <LinkButton
            testID="help-link"
            label={t('interview.help')}
            onPress={() => setHelpOpen(true)}
          />
          <HelpSheet visible={helpOpen} text={help} onClose={() => setHelpOpen(false)} />
        </View>
      ) : null}
    </View>
  );
}
