import { View } from 'react-native';
import { Field, LinkButton, PrimaryButton, SecondaryButton, Text } from '../../../components/ui';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import type { MessageKey } from '../../../i18n/messages';
import { ClosingPlans } from '../../plans';
import type { DeletionNotice, DeletionStep } from '../hooks/useAccountDeletion';

export interface DeleteSectionProps {
  step: DeletionStep;
  password: string;
  error: string | undefined;
  /** The account has no password: the person confirms with Google instead (web window or the phone's system browser). */
  withGoogle: boolean;
  /** Identity recorded a fresh Google confirmation; the deletion needs no password now. */
  googleConfirmed: boolean;
  /** The window is on its way to Google, or the phone's system browser is open. */
  redirecting: boolean;
  notice: DeletionNotice | undefined;
  onPassword: (value: string) => void;
  onOpen: () => void;
  onCancel: () => void;
  onConfirm: () => void;
  onConfirmWithGoogle: () => void;
}

/** The proof of the person: the password typed again, or the way to Google and back for an account without one. */
function ProofStep(props: DeleteSectionProps) {
  const { t, errorText } = useI18n();
  const colors = useColors();
  const { password, error, withGoogle, googleConfirmed, notice } = props;
  if (withGoogle && googleConfirmed) {
    return (
      <View style={{ gap: space.xs }}>
        <Text color={colors.success} accessibilityRole="alert" testID="delete-google-confirmed">
          {t('account.delete.googleConfirmed')}
        </Text>
        {error ? (
          <Text color={colors.error} accessibilityRole="alert">
            {errorText(error)}
          </Text>
        ) : null}
      </View>
    );
  }
  if (withGoogle) {
    return (
      <View style={{ gap: space.md }}>
        <Text testID="delete-google-hint">{t('account.delete.googleHint')}</Text>
        {notice || error ? (
          <Text color={colors.error} accessibilityRole="alert" testID="delete-google-notice">
            {notice ? t(`account.delete.notice.${notice}` as MessageKey) : errorText(error ?? '')}
          </Text>
        ) : null}
        <PrimaryButton
          testID="delete-google"
          label={t('account.delete.googleConfirm')}
          loading={props.redirecting}
          onPress={props.onConfirmWithGoogle}
        />
      </View>
    );
  }
  return (
    <Field
      testID="delete-password"
      label={t('account.delete.passwordLabel')}
      hint={t('account.delete.passwordHint')}
      {...(error ? { error: errorText(error) } : {})}
      value={password}
      onChangeText={props.onPassword}
      secureTextEntry
      autoCapitalize="none"
      autoComplete="current-password"
      onSubmitEditing={props.onConfirm}
    />
  );
}

/**
 * "Delete your account": says what goes and that it cannot be undone, then asks for the password
 * again (or a fresh confirmation with Google when there is no password). Two steps (the button, then the
 * confirmation) so one tap never deletes anything.
 */
export function DeleteSection(props: DeleteSectionProps) {
  const { t } = useI18n();
  const colors = useColors();
  const { step, password, withGoogle, googleConfirmed } = props;
  const ready = withGoogle ? googleConfirmed : Boolean(password);
  return (
    <View style={{ gap: space.md }} testID="delete-section">
      <Text variant="label" color={colors.textSecondary} accessibilityRole="header">
        {t('account.delete.title')}
      </Text>
      <Text testID="delete-intro">{t('account.delete.intro')}</Text>
      <Text color={colors.textSecondary}>{t('account.delete.hint')}</Text>
      {step === 'closed' ? (
        <SecondaryButton
          testID="delete-start"
          label={t('account.delete.start')}
          onPress={props.onOpen}
        />
      ) : (
        <View style={{ gap: space.md }}>
          <ClosingPlans />
          <ProofStep {...props} />
          {withGoogle && !googleConfirmed ? null : (
            <PrimaryButton
              testID="delete-confirm"
              label={t('account.delete.confirm')}
              loading={step === 'deleting'}
              disabled={!ready}
              onPress={props.onConfirm}
            />
          )}
          <LinkButton
            testID="delete-cancel"
            label={t('account.delete.cancel')}
            onPress={step === 'deleting' ? () => undefined : props.onCancel}
          />
        </View>
      )}
    </View>
  );
}
