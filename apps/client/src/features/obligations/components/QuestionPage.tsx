import type { ObligationQuestion } from '@taxfiller/api-types';
import { useCallback, useEffect, useRef } from 'react';
import { View } from 'react-native';
import { Announcement } from '../../../components/announcer';
import { LinkButton, PrimaryButton, Screen, Text } from '../../../components/ui';
import { useCopy } from '../../../i18n/useCopy';
import { localText } from '../../../interview/logic';
import { useColors, useI18n } from '../../../providers';
import { motion, space } from '../../../theme/tokens';
import type { Profile } from '../hooks/useProfile';
import { isAnswered, profileProgress } from '../model/profile';
import { AnswerInput } from './AnswerInput';
import { Amounts } from './Hints';
import { ProfileProgressBar } from './ProfileProgressBar';

/** A single choice moves on by itself, after the tick was seen; the other kinds wait for Continue. */
function useMoveOn(goOn: (key: string) => void) {
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(
    () => () => {
      clearTimeout(timer.current);
    },
    [],
  );
  return useCallback(
    (key: string) => {
      clearTimeout(timer.current);
      timer.current = setTimeout(goOn, motion.durationMs, key);
    },
    [goOn],
  );
}

function QuestionBody({
  question,
  children,
}: Readonly<{ question: ObligationQuestion; children: React.ReactNode }>) {
  const { lang } = useI18n();
  const colors = useColors();
  const copyOf = useCopy();
  const help = localText(question.help, lang);
  const title = localText(question.text, lang);
  return (
    <>
      <View style={{ gap: space.md }}>
        <Text variant="question" accessibilityRole="header" testID="obligation-question">
          {title}
        </Text>
        <Announcement message={title} />
        {help ? (
          <Text color={colors.textSecondary} testID="obligation-help">
            {help}
          </Text>
        ) : null}
        <Amounts amounts={question.amounts} testID="obligation-question-amounts" />
        {question.optional ? (
          <Text variant="caption" color={colors.textSecondary}>
            {copyOf('obligations.optional')}
          </Text>
        ) : null}
      </View>
      {children}
    </>
  );
}

function Foot({ profile, question }: Readonly<{ profile: Profile; question: ObligationQuestion }>) {
  const copyOf = useCopy();
  const { t } = useI18n();
  const { key, optional } = question;
  const answered = isAnswered(profile.answers, key);
  return (
    <>
      <PrimaryButton
        testID="obligation-continue"
        label={t('common.continue')}
        disabled={!answered && !optional}
        onPress={() => {
          profile.goOn(key);
        }}
      />
      {!answered && !optional ? (
        <LinkButton
          testID="obligation-later"
          label={copyOf('obligations.later')}
          onPress={() => {
            profile.goOn(key);
          }}
        />
      ) : null}
      {Object.keys(profile.answers).length > 0 ? (
        <LinkButton
          testID="obligation-see-result"
          label={copyOf('obligations.seeResult')}
          onPress={profile.showResult}
        />
      ) : null}
    </>
  );
}

/**
 * One question at a time: the phone's way through the profile, and the way back to a single answer from the result on
 * every width. Mounted anew for each question (its key).
 */
export function QuestionPage({
  question,
  questions,
  profile,
  onLeave,
}: Readonly<{
  question: ObligationQuestion;
  questions: ObligationQuestion[];
  profile: Profile;
  onLeave: () => void;
}>) {
  const { t } = useI18n();
  const colors = useColors();
  const copyOf = useCopy();
  const moveOn = useMoveOn(profile.goOn);
  const { goBack } = profile;
  const back = useCallback(() => {
    (goBack ?? onLeave)();
    return true;
  }, [goBack, onLeave]);
  const oneTap = question.type === 'yes_no' || question.type === 'choice';
  return (
    <Screen scroll onBack={back} footer={<Foot profile={profile} question={question} />}>
      <LinkButton
        testID="obligation-back"
        align="flex-start"
        label={`‹ ${t('common.back')}`}
        accessibilityLabel={t('common.back')}
        onPress={back}
      />
      <ProfileProgressBar progress={profileProgress(questions, profile.answers)} />
      <QuestionBody question={question}>
        <AnswerInput
          question={question}
          answer={profile.answers[question.key]}
          inline={false}
          onAnswer={(answer) => {
            profile.setAnswer(question.key, answer);
            if (oneTap && answer !== undefined) moveOn(question.key);
          }}
        />
      </QuestionBody>
      <Text variant="caption" color={colors.textSecondary} testID="obligation-private">
        {copyOf('obligations.private')}
      </Text>
    </Screen>
  );
}
