import type { ReactNode } from 'react';
import { View } from 'react-native';
import {
  Card,
  LinkButton,
  PrimaryButton,
  Screen,
  SecondaryButton,
  Text,
} from '../../../components/ui';
import { localText } from '../../../interview/logic';
import type { Outcome } from '../../../interview/types';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import { useFlag } from '../../flags/useFlag';

/** What every stop screen needs; the reason picks which screen draws it. */
export interface StopScreenProps {
  outcome: Outcome;
  /** Opens the question that decided the outcome; absent when the server named none and there is no previous one. */
  onChangeAnswer?: (() => void) | undefined;
  onHome: () => void;
  /** Handoff only: opens the accountant-mode entry point. Not wired yet (accountant mode is not built). */
  onFindAccountant?: (() => void) | undefined;
  /** Not-covered only: asks to be told when the situation is supported. Not wired yet (no way to send it). */
  onNotifyMe?: (() => void) | undefined;
}

/** Title, text and the optional not-legal-advice line, then the actions; the same frame for every reason. */
function StopFrame({
  outcome,
  onChangeAnswer,
  onHome,
  primary,
  children,
}: Pick<StopScreenProps, 'outcome' | 'onChangeAnswer' | 'onHome'> & {
  /** Replaces Home as the primary action; Home then becomes a link. */
  primary?: ReactNode;
  children?: ReactNode;
}) {
  const colors = useColors();
  const { t, lang } = useI18n();
  return (
    <Screen
      footer={
        <>
          {primary ?? (
            <PrimaryButton testID="outcome-home" label={t('interview.home')} onPress={onHome} />
          )}
          {onChangeAnswer ? (
            <SecondaryButton
              testID="outcome-change"
              label={t('interview.outcomeChange')}
              onPress={onChangeAnswer}
            />
          ) : null}
          {primary ? (
            <LinkButton
              testID="outcome-home"
              label={t('interview.home')}
              color={colors.textSecondary}
              onPress={onHome}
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
        {children}
        {outcome.verify ? (
          <Text variant="body" color={colors.textSecondary} testID="outcome-verify">
            {t('interview.outcomeNotAdvice')}
          </Text>
        ) : null}
      </View>
    </Screen>
  );
}

/** Screen 9: the person need not file. The server's text says why; this adds what to keep. */
export function NoReturnScreen(props: StopScreenProps) {
  const { t } = useI18n();
  return (
    <View testID="stop-noReturn" style={{ flex: 1 }}>
      <StopFrame {...props}>
        <Card>
          <Text variant="label" accessibilityRole="header" aria-level={2}>
            {t('interview.stop.noReturnKeepTitle')}
          </Text>
          <Text testID="outcome-keep">{t('interview.stop.noReturnKeep')}</Text>
        </Card>
      </StopFrame>
    </View>
  );
}

/** Screen 10: outside what the product supports. The server's text names what is not covered. */
export function NotCoveredScreen(props: StopScreenProps) {
  const { t } = useI18n();
  const { onNotifyMe } = props;
  return (
    <View testID="stop-notCovered" style={{ flex: 1 }}>
      <StopFrame {...props}>
        <Card>
          <Text variant="label" accessibilityRole="header" aria-level={2}>
            {t('interview.stop.notCoveredTitle')}
          </Text>
          <Text testID="outcome-not-covered">{t('interview.stop.notCoveredBody')}</Text>
        </Card>
        {onNotifyMe ? (
          <SecondaryButton
            testID="outcome-notify"
            label={t('interview.stop.notifyMe')}
            onPress={onNotifyMe}
          />
        ) : null}
      </StopFrame>
    </View>
  );
}

/**
 * Screen 11: supported only with an accountant. With the flag `accountant.network` on and an entry
 * point wired, the primary action opens it; otherwise the screen only says whom to contact.
 */
export function HandoffScreen(props: StopScreenProps) {
  const { t } = useI18n();
  const network = useFlag('accountant.network');
  const { onFindAccountant } = props;
  const entry = network ? onFindAccountant : undefined;
  return (
    <View testID="stop-handoff" style={{ flex: 1 }}>
      <StopFrame
        {...props}
        primary={
          entry ? (
            <PrimaryButton
              testID="outcome-accountant"
              label={t('interview.stop.handoffFind')}
              onPress={entry}
            />
          ) : undefined
        }
      >
        <Card>
          <Text variant="label" accessibilityRole="header" aria-level={2}>
            {t('interview.stop.handoffTitle')}
          </Text>
          <Text testID="outcome-handoff">{t('interview.stop.handoffBody')}</Text>
          {entry ? null : (
            <Text testID="outcome-contact">{t('interview.stop.handoffContact')}</Text>
          )}
        </Card>
      </StopFrame>
    </View>
  );
}

/** Screen 12: a reason this app does not know (a newer server, or none sent): the server's own title and text. */
export function GenericStopScreen(props: StopScreenProps) {
  return (
    <View testID="stop-generic" style={{ flex: 1 }}>
      <StopFrame {...props} />
    </View>
  );
}
