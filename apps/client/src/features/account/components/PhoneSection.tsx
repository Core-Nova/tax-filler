import { ActivityIndicator, View } from 'react-native';
import { DangerAction } from '../../../components/ConfirmDialog';
import { Field, LinkButton, PrimaryButton, SecondaryButton, Text } from '../../../components/ui';
import { fill } from '../../../documents/logic';
import type { MessageKey } from '../../../i18n/messages';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import type { PhoneForm, PhoneLoad } from '../hooks/usePhone';
import { isPhoneError, lastDigits, maskPhone } from '../model/phone';
import { ReauthPrompt, type ReauthPromptProps } from './ReauthPrompt';

export interface PhoneSectionProps {
  load: PhoneLoad;
  form: PhoneForm;
  /** Seconds until another code may be asked for; 0 when it may be now. */
  wait: number;
  reauth: ReauthPromptProps;
  onOpen: () => void;
  onClose: () => void;
  onValue: (value: string) => void;
  onCode: (value: string) => void;
  onSend: () => void;
  onResend: () => void;
  onConfirm: () => void;
  onRemove: () => void;
  onRetry: () => void;
}

/** The text of an error code: its own text under `phone.error.*`, otherwise the shared one (network, generic). */
export function usePhoneErrorText(): (code: string) => string {
  const { t, errorText } = useI18n();
  return (code) => (isPhoneError(code) ? t(`phone.error.${code}` as MessageKey) : errorText(code));
}

/** The number field and "Send code"; the person types the whole number, so it is shown as typed. */
function NumberForm({
  form,
  reauth,
  hasNumber,
  onValue,
  onSend,
  onClose,
}: Pick<PhoneSectionProps, 'form' | 'reauth' | 'onValue' | 'onSend' | 'onClose'> & {
  hasNumber: boolean;
}) {
  const { t } = useI18n();
  const errorText = usePhoneErrorText();
  const ready = form.value.trim().length > 0 && form.busy === null && !reauth.state.open;
  return (
    <View style={{ gap: space.sm }} testID="phone-form">
      <Field
        testID="phone-number"
        label={t('phone.numberLabel')}
        hint={t('phone.numberHint')}
        {...(form.error ? { error: errorText(form.error) } : {})}
        value={form.value}
        onChangeText={onValue}
        keyboardType="phone-pad"
        inputMode="tel"
        autoComplete="tel"
        textContentType="telephoneNumber"
        autoCapitalize="none"
        placeholder="+359 88 000 0000"
        onSubmitEditing={() => ready && onSend()}
      />
      <PrimaryButton
        testID="phone-send"
        label={t('phone.send')}
        loading={form.busy === 'send'}
        disabled={!ready}
        onPress={onSend}
      />
      <ReauthPrompt {...reauth} />
      {hasNumber ? (
        <LinkButton
          testID="phone-cancel"
          label={t('phone.cancel')}
          align="flex-start"
          onPress={form.busy ? () => undefined : onClose}
        />
      ) : null}
    </View>
  );
}

/** The 6-digit code of a number that is not confirmed yet, with "Send a new code" after the wait. */
function CodeForm({
  number,
  form,
  wait,
  onCode,
  onConfirm,
  onResend,
  onOpen,
}: Pick<PhoneSectionProps, 'form' | 'wait' | 'onCode' | 'onConfirm' | 'onResend' | 'onOpen'> & {
  number: string;
}) {
  const { t } = useI18n();
  const colors = useColors();
  const errorText = usePhoneErrorText();
  const ready = form.code.length === 6 && form.busy === null;
  return (
    <View style={{ gap: space.sm }} testID="phone-code-form">
      <Text testID="phone-pending">{fill(t('phone.pending'), { last: lastDigits(number) })}</Text>
      <Field
        testID="phone-code"
        label={t('phone.codeLabel')}
        hint={t('phone.codeHint')}
        {...(form.error ? { error: errorText(form.error) } : {})}
        value={form.code}
        onChangeText={onCode}
        keyboardType="number-pad"
        inputMode="numeric"
        autoComplete="one-time-code"
        textContentType="oneTimeCode"
        maxLength={6}
        autoCapitalize="none"
        onSubmitEditing={() => ready && onConfirm()}
      />
      <PrimaryButton
        testID="phone-confirm"
        label={t('phone.confirm')}
        loading={form.busy === 'confirm'}
        disabled={!ready}
        onPress={onConfirm}
      />
      <SecondaryButton
        testID="phone-resend"
        label={t('phone.resend')}
        disabled={wait > 0 || form.busy !== null}
        onPress={onResend}
      />
      {wait > 0 ? (
        <Text variant="caption" color={colors.textSecondary} testID="phone-wait">
          {fill(t('phone.resendIn'), { seconds: String(wait) })}
        </Text>
      ) : null}
      <LinkButton
        testID="phone-other"
        label={t('phone.other')}
        align="flex-start"
        onPress={onOpen}
      />
    </View>
  );
}

/** The confirmed number, masked; "Change number" and "Remove number" (after a confirmation). */
function VerifiedBlock({
  number,
  busy,
  error,
  onOpen,
  onRemove,
}: Pick<PhoneSectionProps, 'onOpen' | 'onRemove'> & {
  number: string;
  busy: boolean;
  error: string | undefined;
}) {
  const { t } = useI18n();
  const colors = useColors();
  const errorText = usePhoneErrorText();
  return (
    <View style={{ gap: space.sm }} testID="phone-verified">
      <View
        accessible
        accessibilityLabel={fill(t('phone.verifiedLabel'), { last: lastDigits(number) })}
        testID="phone-verified-line"
      >
        <Text>{fill(t('phone.verifiedLine'), { masked: maskPhone(number) })}</Text>
      </View>
      <Text variant="label" color={colors.success}>
        {t('phone.verified')}
      </Text>
      <SecondaryButton testID="phone-change" label={t('phone.change')} onPress={onOpen} />
      <DangerAction
        testID="phone-remove"
        label={t('phone.remove')}
        confirmLabel={t('phone.removeConfirm')}
        message={t('phone.removeMessage')}
        busy={busy}
        onConfirm={onRemove}
      />
      {error ? (
        <Text color={colors.error} accessibilityRole="alert" testID="phone-error">
          {errorText(error)}
        </Text>
      ) : null}
    </View>
  );
}

/** "Phone number" (AF21): enter, confirm with the texted code, change, remove. Hidden while the server says there is none. */
export function PhoneSection(props: PhoneSectionProps) {
  const { load, onRetry } = props;
  const { t } = useI18n();
  const colors = useColors();
  if (load.status === 'hidden') return null;
  const number = load.status === 'ready' ? load.phone.number : null;
  return (
    <View style={{ gap: space.md }} testID="phone-section">
      <Text variant="label" color={colors.textSecondary} accessibilityRole="header">
        {t('phone.title')}
      </Text>
      <Text>{t('phone.intro')}</Text>
      {load.status === 'loading' ? (
        <ActivityIndicator color={colors.brand} accessibilityLabel={t('common.loading')} />
      ) : null}
      {load.status === 'error' ? (
        <View style={{ gap: space.sm }}>
          <Text color={colors.error} accessibilityRole="alert" testID="phone-load-error">
            {t('phone.loadFailed')}
          </Text>
          <LinkButton testID="phone-retry" label={t('common.tryAgain')} onPress={onRetry} />
        </View>
      ) : null}
      {load.status === 'ready' ? <PhoneStageBlock {...props} number={number} load={load} /> : null}
    </View>
  );
}

function PhoneStageBlock(props: PhoneSectionProps & { number: string | null; load: PhoneLoad }) {
  const { load, form, number } = props;
  if (load.status !== 'ready') return null;
  if (form.editing || load.stage === 'none') {
    return <NumberForm {...props} hasNumber={number !== null} />;
  }
  if (load.stage === 'pending' && number) return <CodeForm {...props} number={number} />;
  return number ? (
    <VerifiedBlock
      number={number}
      busy={form.busy === 'remove'}
      error={form.error}
      onOpen={props.onOpen}
      onRemove={props.onRemove}
    />
  ) : null;
}
