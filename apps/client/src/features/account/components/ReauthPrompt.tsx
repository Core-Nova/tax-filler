import { View } from 'react-native';
import { Field, LinkButton, PrimaryButton, Text } from '../../../components/ui';
import { useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import type { ReauthState } from '../hooks/useReauthentication';

export interface ReauthPromptProps {
  state: ReauthState;
  onPassword: (value: string) => void;
  onConfirm: () => void;
  onCancel: () => void;
}

/**
 * "Type your password again" (G17): changes of how the account signs in need a sign-in from the last few minutes. Says why,
 * asks for the password, and leaves the change waiting until it is confirmed or cancelled.
 */
export function ReauthPrompt({ state, onPassword, onConfirm, onCancel }: ReauthPromptProps) {
  const { t, errorText } = useI18n();
  if (!state.open) return null;
  const ready = Boolean(state.password) && !state.busy;
  return (
    <View style={{ gap: space.sm }} testID="reauth-prompt">
      <Text accessibilityRole="alert">{t('account.reauth.why')}</Text>
      <Field
        testID="reauth-password"
        label={t('account.reauth.passwordLabel')}
        {...(state.error ? { error: errorText(state.error) } : {})}
        value={state.password}
        onChangeText={onPassword}
        secureTextEntry
        autoCapitalize="none"
        autoComplete="current-password"
        onSubmitEditing={() => ready && onConfirm()}
      />
      <PrimaryButton
        testID="reauth-confirm"
        label={t('account.reauth.confirm')}
        loading={state.busy}
        disabled={!ready}
        onPress={onConfirm}
      />
      <LinkButton
        testID="reauth-cancel"
        label={t('account.reauth.cancel')}
        align="flex-start"
        onPress={state.busy ? () => undefined : onCancel}
      />
    </View>
  );
}
