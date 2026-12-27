import type { ObligationQuestion } from '@taxfiller/api-types';
import { View } from 'react-native';
import { Card, LinkButton, PrimaryButton, Screen, Text } from '../../../components/ui';
import { useCopy } from '../../../i18n/useCopy';
import { localText } from '../../../interview/logic';
import { useColors, useI18n } from '../../../providers';
import { size, space } from '../../../theme/tokens';
import type { Profile } from '../hooks/useProfile';
import { isAnswered, profileProgress, questionGroups } from '../model/profile';
import { AnswerInput } from './AnswerInput';
import { Amounts } from './Hints';
import { ProfileProgressBar } from './ProfileProgressBar';

/** One question inside a group, with its help and amounts beside it and a way to take the answer back. */
function GroupQuestion({
  question,
  profile,
}: Readonly<{ question: ObligationQuestion; profile: Profile }>) {
  const { lang } = useI18n();
  const colors = useColors();
  const copyOf = useCopy();
  const { key } = question;
  const title = localText(question.text, lang);
  const help = localText(question.help, lang);
  return (
    <View
      testID={`obligation-question-${key}`}
      role="group"
      aria-label={title}
      style={{ gap: space.sm }}
    >
      <Text variant="answer" accessibilityRole="header" aria-level={2}>
        {title}
      </Text>
      {help ? <Text color={colors.textSecondary}>{help}</Text> : null}
      <Amounts amounts={question.amounts} testID={`obligation-amounts-${key}`} />
      {question.optional ? (
        <Text variant="caption" color={colors.textSecondary}>
          {copyOf('obligations.optional')}
        </Text>
      ) : null}
      <AnswerInput
        question={question}
        answer={profile.answers[key]}
        inline
        onAnswer={(answer) => {
          profile.setAnswer(key, answer);
        }}
      />
      {isAnswered(profile.answers, key) ? (
        <LinkButton
          testID={`obligation-clear-${key}`}
          align="flex-start"
          label={copyOf('obligations.clear')}
          accessibilityLabel={`${copyOf('obligations.clear')}: ${title}`}
          onPress={() => {
            profile.setAnswer(key, undefined);
          }}
        />
      ) : null}
    </View>
  );
}

/**
 * The profile on a wide page: every question that is asked, a question and its follow-ups in one card. Each answer counts
 * at once, so follow-ups appear and go as the person answers; nothing has to be answered to see the result.
 */
export function ProfileGroups({
  year,
  questions,
  profile,
}: Readonly<{ year: number; questions: ObligationQuestion[]; profile: Profile }>) {
  const colors = useColors();
  const copyOf = useCopy();
  return (
    <Screen
      scroll
      wide
      footer={
        <View
          style={{ flexDirection: 'row', alignItems: 'center', gap: space.xl, flexWrap: 'wrap' }}
        >
          <View style={{ flexGrow: 1, flexBasis: size.sidePanel }}>
            <ProfileProgressBar progress={profileProgress(questions, profile.answers)} />
          </View>
          <View style={{ width: size.frameButton }}>
            <PrimaryButton
              testID="obligation-see-result"
              label={copyOf('obligations.seeResult')}
              onPress={profile.showResult}
            />
          </View>
        </View>
      }
    >
      <Text variant="question" accessibilityRole="header" testID="obligations-title">
        {copyOf('obligations.titleYear', { year: String(year) })}
      </Text>
      <Text>{copyOf('obligations.entry.intro')}</Text>
      <Text variant="caption" color={colors.textSecondary} testID="obligation-private">
        {`${copyOf('obligations.private')} ${copyOf('obligations.groups.hint')}`}
      </Text>
      {questionGroups(profile.asked).map((group) => (
        <Card key={group[0]?.key} testID={`obligation-group-${group[0]?.key ?? ''}`}>
          <View style={{ gap: space.xl }}>
            {group.map((q) => (
              <GroupQuestion key={q.key} question={q} profile={profile} />
            ))}
          </View>
        </Card>
      ))}
    </Screen>
  );
}
