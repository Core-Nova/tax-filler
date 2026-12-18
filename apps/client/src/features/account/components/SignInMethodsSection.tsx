import { useEffect, useRef } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { LinkButton, SecondaryButton, Text, type TapRef } from '../../../components/ui';
import { fill } from '../../../documents/logic';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import type { SignInState, UnlinkStep } from '../hooks/useSignInMethods';
import { ReauthPrompt, type ReauthPromptProps } from './ReauthPrompt';
import { formatWhen } from '../model/format';
import { sectionVisible } from '../model/signIn';

export interface SignInMethodsProps {
  state: SignInState;
  step: UnlinkStep;
  linking: boolean;
  error: string | undefined;
  onLink: () => void;
  onAskUnlink: () => void;
  onCancelUnlink: () => void;
  onUnlink: () => void;
  onRetry: () => void;
  /** The forgot-password flow: how an account without a password gets one. */
  onSetPassword: () => void;
  /** G17: the password typed again before a link or unlink, when identity asks for a recent sign-in. */
  reauth?: ReauthPromptProps | undefined;
}

/** Focus follows the person: to the confirm button when it opens, back to "Unlink" when it closes. */
function useFocusAfterSteps(step: UnlinkStep) {
  const unlinkRef = useRef<TapRef>(null);
  const confirmRef = useRef<TapRef>(null);
  const previous = useRef<UnlinkStep>('idle');
  useEffect(() => {
    if (step === 'confirming') confirmRef.current?.focus?.();
    if (step === 'idle' && previous.current !== 'idle') unlinkRef.current?.focus?.();
    previous.current = step;
  }, [step]);
  return { unlinkRef, confirmRef };
}

function Row({ label, value, testID }: { label: string; value: string; testID: string }) {
  const colors = useColors();
  return (
    <View style={{ gap: space.xs }} testID={testID}>
      <Text variant="answer">{label}</Text>
      <Text variant="caption" color={colors.textSecondary}>
        {value}
      </Text>
    </View>
  );
}

function ErrorLine({ error, onSetPassword }: Pick<SignInMethodsProps, 'error' | 'onSetPassword'>) {
  const { t, errorText } = useI18n();
  const colors = useColors();
  if (!error) return null;
  if (error === 'last_sign_in_method') {
    return (
      <View style={{ gap: space.xs }} testID="signin-last-method">
        <Text color={colors.error} accessibilityRole="alert">
          {t('account.signin.lastMethod')}
        </Text>
        <LinkButton
          testID="signin-set-password"
          label={t('account.signin.setPassword')}
          align="flex-start"
          onPress={onSetPassword}
        />
      </View>
    );
  }
  return (
    <Text color={colors.error} accessibilityRole="alert" testID="signin-error">
      {errorText(error)}
    </Text>
  );
}

/** "How you sign in": the password (set or not) and Google (linked since a date, or a way to link it). */
export function SignInMethodsSection(props: SignInMethodsProps) {
  const { state, step, linking, error, onLink, onAskUnlink, onCancelUnlink, onUnlink } = props;
  const { t, lang } = useI18n();
  const colors = useColors();
  const { unlinkRef, confirmRef } = useFocusAfterSteps(step);
  if (state.status === 'hidden') return null;
  if (state.status === 'ready' && !sectionVisible(state.view)) return null;
  return (
    <View style={{ gap: space.md }} testID="signin-section">
      <Text variant="label" color={colors.textSecondary} accessibilityRole="header">
        {t('account.signin.title')}
      </Text>
      <Text>{t('account.signin.intro')}</Text>
      {state.status === 'loading' ? (
        <ActivityIndicator color={colors.brand} accessibilityLabel={t('common.loading')} />
      ) : null}
      {state.status === 'error' ? (
        <>
          <Text color={colors.error} accessibilityRole="alert" testID="signin-load-error">
            {t('account.signin.loadFailed')}
          </Text>
          <LinkButton testID="signin-retry" label={t('common.tryAgain')} onPress={props.onRetry} />
        </>
      ) : null}
      {state.status === 'ready' ? (
        <>
          <Row
            testID="signin-password"
            label={t('account.signin.password')}
            value={
              state.view.hasPassword
                ? t('account.signin.passwordSet')
                : t('account.signin.passwordNotSet')
            }
          />
          {state.view.hasPassword ? null : (
            <LinkButton
              testID="signin-set-password-link"
              label={t('account.signin.setPassword')}
              align="flex-start"
              onPress={props.onSetPassword}
            />
          )}
          {state.view.googleLinkedAt === undefined ? (
            <>
              <Row
                testID="signin-google"
                label={t('account.signin.google')}
                value={t('account.signin.googleNotLinked')}
              />
              <SecondaryButton
                testID="signin-link"
                label={linking ? t('account.signin.linking') : t('account.signin.link')}
                onPress={linking ? () => undefined : onLink}
              />
            </>
          ) : (
            <>
              <Row
                testID="signin-google"
                label={t('account.signin.google')}
                value={fill(t('account.signin.googleLinked'), {
                  when: formatWhen(state.view.googleLinkedAt, lang),
                })}
              />
              {step === 'idle' ? (
                <SecondaryButton
                  testID="signin-unlink"
                  buttonRef={unlinkRef}
                  label={t('account.signin.unlink')}
                  onPress={onAskUnlink}
                />
              ) : (
                <View style={{ gap: space.sm }} testID="signin-unlink-confirm">
                  <Text accessibilityRole="alert">{t('account.signin.unlinkAsk')}</Text>
                  <SecondaryButton
                    testID="signin-unlink-yes"
                    buttonRef={confirmRef}
                    label={t('account.signin.unlinkYes')}
                    onPress={step === 'working' ? () => undefined : onUnlink}
                  />
                  <LinkButton
                    testID="signin-unlink-no"
                    label={t('account.signin.unlinkNo')}
                    onPress={step === 'working' ? () => undefined : onCancelUnlink}
                  />
                </View>
              )}
            </>
          )}
        </>
      ) : null}
      {props.reauth ? <ReauthPrompt {...props.reauth} /> : null}
      <ErrorLine error={error} onSetPassword={props.onSetPassword} />
    </View>
  );
}
