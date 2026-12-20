import { type ReactNode, useEffect } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { LinkButton, Text } from '../../../components/ui';
import type { AnswerValue, Question } from '../../../interview/types';
import { useColors, useI18n } from '../../../providers';
import { useHealthConsent } from '../hooks/useHealthConsent';
import {
  HEALTH_CONSENT_REQUIRED,
  isHealthQuestion,
  noneValueFor,
  stepNeeded,
} from '../model/healthConsent';
import { HealthConsentStep } from './HealthConsentStep';

interface HealthConsentGateProps {
  question: Question;
  /** The case's country; a case without one is Bulgarian. */
  country: string | undefined;
  /** The error code of the last failed save; `health_consent_required` opens the step (consent withdrawn elsewhere). */
  serverError: string | undefined;
  layout: 'screen' | 'inline';
  /** Answers the question with its "none" value (declined); null when the question has none: go back instead. */
  onDecline: (none: AnswerValue | null) => void;
  /** The question, with the error to show under it (the consent error is the step's, not the question's). */
  children: (serverError: string | undefined) => ReactNode;
}

/**
 * V13: stands before a disability question. Flag off, another question, or a given consent: the question as it is. A
 * save that filing refused with `health_consent_required` asks identity again and opens the step.
 */
export function HealthConsentGate(props: Readonly<HealthConsentGateProps>) {
  const { question, country, serverError, layout, onDecline, children } = props;
  const consent = useHealthConsent();
  const { t } = useI18n();
  const colors = useColors();
  const refused = serverError === HEALTH_CONSENT_REQUIRED;
  const health = consent.enabled && isHealthQuestion(country, question.key);
  const { refresh } = consent;
  useEffect(() => {
    if (health && refused) refresh();
  }, [health, refused, refresh]);

  const shown = refused ? undefined : serverError;
  if (!health) return <>{children(serverError)}</>;
  if (consent.status === 'loading') {
    return (
      <ActivityIndicator color={colors.brand} accessibilityLabel={t('healthConsent.loading')} />
    );
  }
  if (consent.status === 'error') {
    return (
      <View style={{ gap: 8 }}>
        <Text color={colors.error} accessibilityRole="alert" testID="health-load-failed">
          {t('healthConsent.loadFailed')}
        </Text>
        <LinkButton testID="health-retry" label={t('common.tryAgain')} onPress={consent.reload} />
      </View>
    );
  }
  if (!stepNeeded(consent.status, refused)) return <>{children(shown)}</>;
  return (
    <HealthConsentStep
      layout={layout}
      ownerOnly={consent.status === 'unavailable'}
      saving={consent.saving}
      error={consent.error}
      onAgree={() => void consent.give()}
      onDecline={() => {
        onDecline(noneValueFor(question));
      }}
    />
  );
}
