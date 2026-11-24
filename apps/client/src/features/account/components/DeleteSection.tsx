import { View } from 'react-native';
import { Field, LinkButton, PrimaryButton, SecondaryButton, Text } from '../../../components/ui';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import type { DeletionStep } from '../hooks/useAccountDeletion';

/**
 * "Delete your account": says what goes and that it cannot be undone, then asks for the password
 * again. Two steps (the button, then the confirmation) so one tap never deletes anything.
 */
export function DeleteSection({
  step,
  password,
  error,
  onPassword,
  onOpen,
  onCancel,
  onConfirm,
}: {
  step: DeletionStep;
  password: string;
  error: string | undefined;
  onPassword: (value: string) => void;
  onOpen: () => void;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const { t, errorText } = useI18n();
  const colors = useColors();
  return (
    <View style={{ gap: space.md }} testID="delete-section">
      <Text variant="label" color={colors.textSecondary} accessibilityRole="header">
        {t('account.delete.title')}
      </Text>
      <Text testID="delete-intro">{t('account.delete.intro')}</Text>
      <Text color={colors.textSecondary}>{t('account.delete.hint')}</Text>
      {step === 'closed' ? (
        <SecondaryButton testID="delete-start" label={t('account.delete.start')} onPress={onOpen} />
      ) : (
        <View style={{ gap: space.md }}>
          <Field
            testID="delete-password"
            label={t('account.delete.passwordLabel')}
            hint={t('account.delete.passwordHint')}
            {...(error ? { error: errorText(error) } : {})}
            value={password}
            onChangeText={onPassword}
            secureTextEntry
            autoCapitalize="none"
            autoComplete="current-password"
            onSubmitEditing={onConfirm}
          />
          <PrimaryButton
            testID="delete-confirm"
            label={t('account.delete.confirm')}
            loading={step === 'deleting'}
            disabled={!password}
            onPress={onConfirm}
          />
          <LinkButton
            testID="delete-cancel"
            label={t('account.delete.cancel')}
            onPress={step === 'deleting' ? () => undefined : onCancel}
          />
        </View>
      )}
    </View>
  );
}
