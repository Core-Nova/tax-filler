import { View } from 'react-native';
import { Field, LinkButton, PrimaryButton, SecondaryButton, Text } from '../../../components/ui';
import { fill } from '../../../documents/logic';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import type { PasswordChangeState } from '../hooks/usePasswordChange';
import { MIN_PASSWORD_LENGTH } from '../model/accountChanges';
import { ReauthPrompt, type ReauthPromptProps } from './ReauthPrompt';

export interface PasswordChangeSectionProps {
  state: PasswordChangeState;
  onOpen: () => void;
  onValue: (value: string) => void;
  onSubmit: () => void;
  onClose: () => void;
  /** The forgot-password flow: how an account without a password gets one (`no_password`). */
  onSetPassword: () => void;
  /** G17: the password typed again when identity asks for a recent sign-in. */
  reauth: ReauthPromptProps;
}

/** The result line: done (with how many devices were signed out) or the refusal. */
function Outcome({
  state,
  onSetPassword,
}: Pick<PasswordChangeSectionProps, 'state' | 'onSetPassword'>) {
  const { t } = useI18n();
  const colors = useColors();
  if (state.ended !== undefined) {
    return (
      <Text accessibilityRole="alert" color={colors.success} testID="password-change-done">
        {fill(t('account.password.done'), { count: String(state.ended) })}
      </Text>
    );
  }
  if (state.error !== 'no_password') return null;
  return (
    <LinkButton
      testID="password-change-set-password"
      label={t('account.signin.setPassword')}
      align="flex-start"
      onPress={onSetPassword}
    />
  );
}

/** "Change password" (G17a): a new password; the other devices are signed out, this one stays. */
export function PasswordChangeSection(props: PasswordChangeSectionProps) {
  const { state, onOpen, onValue, onSubmit, onClose } = props;
  const { t, errorText } = useI18n();
  const colors = useColors();
  const ready = state.value.length > 0 && !state.busy && !props.reauth.state.open;
  return (
    <View style={{ gap: space.md }} testID="password-change-section">
      <Text variant="label" color={colors.textSecondary} accessibilityRole="header">
        {t('account.password.title')}
      </Text>
      {state.open ? (
        <View style={{ gap: space.sm }} testID="password-change-form">
          <Text>{t('account.password.intro')}</Text>
          <Field
            testID="password-change-new"
            label={t('account.password.newLabel')}
            hint={fill(t('account.password.hint'), { min: String(MIN_PASSWORD_LENGTH) })}
            {...(state.error ? { error: errorText(state.error) } : {})}
            value={state.value}
            onChangeText={onValue}
            secureTextEntry
            autoCapitalize="none"
            autoComplete="new-password"
            onSubmitEditing={() => ready && onSubmit()}
          />
          <PrimaryButton
            testID="password-change-save"
            label={t('account.password.save')}
            loading={state.busy}
            disabled={!ready}
            onPress={onSubmit}
          />
          <ReauthPrompt {...props.reauth} />
          <LinkButton
            testID="password-change-cancel"
            label={t('account.reauth.cancel')}
            align="flex-start"
            onPress={state.busy ? () => undefined : onClose}
          />
        </View>
      ) : (
        <SecondaryButton
          testID="password-change-open"
          label={t('account.password.open')}
          onPress={onOpen}
        />
      )}
      <Outcome state={state} onSetPassword={props.onSetPassword} />
    </View>
  );
}
