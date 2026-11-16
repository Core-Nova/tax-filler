import { useCallback } from 'react';
import { type Href, useRouter } from 'expo-router';
import { ActivityIndicator, View } from 'react-native';
import { LinkButton, PrimaryButton, Screen, Text } from '../../../components/ui';
import { isSupportedSchema } from '../../../interview/logic';
import type { InterviewResponse } from '../../../interview/types';
import { useColors, useI18n } from '../../../providers';
import { type Load, useInterviewStep } from '../hooks/useInterviewStep';
import { OutcomeScreen } from './OutcomeScreen';
import { QuestionScreen } from './QuestionScreen';
import { SectionDoneScreen } from './SectionDoneScreen';

function Loading() {
  const colors = useColors();
  const { t } = useI18n();
  return (
    <Screen>
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator color={colors.brand} accessibilityLabel={t('common.loading')} />
      </View>
    </Screen>
  );
}

function LoadFailed({
  code,
  onRetry,
  onHome,
}: {
  code: string;
  onRetry: () => void;
  onHome: () => void;
}) {
  const { t, errorText } = useI18n();
  return (
    <Screen
      footer={
        <>
          <PrimaryButton testID="retry" label={t('common.tryAgain')} onPress={onRetry} />
          <LinkButton label={t('interview.home')} onPress={onHome} />
        </>
      }
    >
      <Text variant="title" accessibilityRole="header" testID="load-error">
        {errorText(code === 'network' ? 'network' : code)}
      </Text>
    </Screen>
  );
}

function UpdateApp({ onHome }: { onHome: () => void }) {
  const { t } = useI18n();
  return (
    <Screen footer={<LinkButton label={t('interview.home')} onPress={onHome} />}>
      <Text variant="question" accessibilityRole="header" testID="update-app">
        {t('interview.updateTitle')}
      </Text>
      <Text>{t('interview.updateBody')}</Text>
    </Screen>
  );
}

function failureOf(load: Load, data: InterviewResponse | null): string | undefined {
  if (load.status === 'error') return load.code;
  return data ? undefined : 'generic';
}

/**
 * The screen behind /interview/<key>: loads the step the server gives for that address and
 * shows a question, an outcome screen, the "all answered" screen, or a load, error or update state.
 */
export function InterviewScreen({ routeKey }: { routeKey: string | undefined }) {
  const router = useRouter();
  const { load, data, busy, serverError, reload, submit, goBack } = useInterviewStep(routeKey);
  const home = useCallback(() => router.replace('/'), [router]);

  if (load.status === 'loading') return <Loading />;
  const failure = failureOf(load, data);
  if (failure || !data)
    return <LoadFailed code={failure ?? 'generic'} onRetry={() => void reload()} onHome={home} />;
  if (!isSupportedSchema(data.step)) return <UpdateApp onHome={home} />;
  const question = data.step.question;
  if (!question && data.step.outcome) {
    return (
      <OutcomeScreen
        step={data.step}
        outcome={data.step.outcome}
        onGoBack={() => void goBack()}
        onHome={home}
      />
    );
  }
  if (!question) {
    return (
      <SectionDoneScreen step={data.step} onContinue={() => router.replace('/documents' as Href)} />
    );
  }
  return (
    <QuestionScreen
      step={data.step}
      question={question}
      currency={data.case.currency}
      stored={data.currentValue}
      busy={busy}
      serverError={serverError}
      onSubmit={(v) => void submit(v)}
      onGoBack={() => void goBack()}
      onHome={home}
    />
  );
}
