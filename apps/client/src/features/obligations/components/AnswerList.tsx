import { useState } from 'react';
import { View } from 'react-native';
import { LinkButton, SecondaryButton, Tap, Text } from '../../../components/ui';
import { useCopy } from '../../../i18n/useCopy';
import { localText } from '../../../interview/logic';
import { useColors, useI18n } from '../../../providers';
import { space, stroke } from '../../../theme/tokens';
import type { Profile } from '../hooks/useProfile';
import { answerWords } from '../model/words';

/** Every question asked with its answer; a press opens the question, and answering it comes back to the result. */
function Answers({ profile }: Readonly<{ profile: Profile }>) {
  const { lang } = useI18n();
  const colors = useColors();
  const copyOf = useCopy();
  return (
    <View>
      {profile.asked.map((q) => {
        const text = localText(q.text, lang);
        const answer = answerWords(q, profile.answers[q.key], { lang, copyOf });
        return (
          <Tap
            key={q.key}
            testID={`change-${q.key}`}
            accessibilityRole="button"
            accessibilityLabel={`${text} ${answer}. ${copyOf('obligations.answers.changeOne')}`}
            onPress={() => {
              profile.openQuestion(q.key);
            }}
            style={{
              gap: space.xs,
              paddingVertical: space.md,
              borderBottomWidth: stroke.hairline,
              borderColor: colors.border,
            }}
          >
            <Text variant="label">{text}</Text>
            <Text variant="label" color={colors.brand}>
              {answer}
            </Text>
          </Tap>
        );
      })}
    </View>
  );
}

/** "Your answers" under the result: folded at first, so the result stays the page. */
export function AnswerList({ profile }: Readonly<{ profile: Profile }>) {
  const copyOf = useCopy();
  const [open, setOpen] = useState(false);
  return (
    <View testID="obligation-answers" style={{ gap: space.md }}>
      <SecondaryButton
        testID="obligation-answers-toggle"
        label={copyOf(open ? 'obligations.answers.hide' : 'obligations.answers.show')}
        onPress={() => {
          setOpen(!open);
        }}
      />
      {open ? <Answers profile={profile} /> : null}
      <LinkButton
        testID="obligation-start-over"
        label={copyOf('obligations.answers.startOver')}
        onPress={profile.startOver}
      />
    </View>
  );
}
