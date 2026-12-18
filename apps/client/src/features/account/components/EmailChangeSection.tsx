import { View } from 'react-native';
import { Field, LinkButton, PrimaryButton, SecondaryButton, Text } from '../../../components/ui';
import { fill } from '../../../documents/logic';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import type { EmailChangeState, EmailConfirmState } from '../hooks/useEmailChange';
import { formatWhen } from '../model/format';
import { ReauthPrompt, type ReauthPromptProps } from './ReauthPrompt';

export interface EmailChangeSectionProps {
  state: EmailChangeState;
  onOpen: () => void;
  onValue: (value: string) => void;
  onSubmit: () => void;
  onClose: () => void;
  /** G17: the password typed again when identity asks for a recent sign-in. */
  reauth: ReauthPromptProps;
}

/** "Change e-mail" (G17a): the new address gets a link; nothing changes until it is opened here, signed in. */
export function EmailChangeSection({
  state,
  onOpen,
  onValue,
  onSubmit,
  onClose,
  reauth,
}: EmailChangeSectionProps) {
  const { t, errorText, lang } = useI18n();
  const colors = useColors();
  const ready = state.value.trim().length > 0 && !state.busy && !reauth.state.open;
  return (
    <View style={{ gap: space.md }} testID="email-change-section">
      <Text variant="label" color={colors.textSecondary} accessibilityRole="header">
        {t('account.email.title')}
      </Text>
      {state.open ? (
        <View style={{ gap: space.sm }} testID="email-change-form">
          <Text>{t('account.email.intro')}</Text>
          <Field
            testID="email-change-new"
            label={t('account.email.newLabel')}
            {...(state.error ? { error: errorText(state.error) } : {})}
            value={state.value}
            onChangeText={onValue}
            autoCapitalize="none"
            autoComplete="email"
            keyboardType="email-address"
            inputMode="email"
            onSubmitEditing={() => ready && onSubmit()}
          />
          <PrimaryButton
            testID="email-change-send"
            label={t('account.email.send')}
            loading={state.busy}
            disabled={!ready}
            onPress={onSubmit}
          />
          <ReauthPrompt {...reauth} />
          <LinkButton
            testID="email-change-cancel"
            label={t('account.reauth.cancel')}
            align="flex-start"
            onPress={state.busy ? () => undefined : onClose}
          />
        </View>
      ) : (
        <SecondaryButton
          testID="email-change-open"
          label={t('account.email.open')}
          onPress={onOpen}
        />
      )}
      {state.sentUntil ? (
        <Text accessibilityRole="alert" testID="email-change-sent">
          {fill(t('account.email.sent'), { when: formatWhen(state.sentUntil, lang) })}
        </Text>
      ) : null}
    </View>
  );
}

/** The result of opening the link from the new address: working, changed, or why not; with a way to close it. */
export function EmailConfirmBanner({
  value,
  onDismiss,
}: {
  value: EmailConfirmState;
  onDismiss: () => void;
}) {
  const { t, errorText } = useI18n();
  const colors = useColors();
  if (value.status === 'idle') return null;
  if (value.status === 'working') {
    return <Text testID="email-confirm-working">{t('account.email.confirming')}</Text>;
  }
  const done = value.status === 'done';
  return (
    <View style={{ gap: space.xs }} testID="email-confirm">
      <Text
        accessibilityRole="alert"
        color={done ? colors.success : colors.error}
        testID="email-confirm-text"
      >
        {done
          ? fill(t('account.email.changed'), { count: String(value.ended) })
          : errorText(value.error)}
      </Text>
      <LinkButton
        testID="email-confirm-close"
        label={t('account.google.close')}
        align="flex-start"
        onPress={onDismiss}
      />
    </View>
  );
}
