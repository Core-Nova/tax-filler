import { ActivityIndicator, View } from 'react-native';
import { LinkButton, SecondaryButton, Tap, Text } from '../../../components/ui';
import { useColors, useI18n } from '../../../providers';
import { radius, size, space, stroke } from '../../../theme/tokens';
import type { TextSettingsLoad } from '../hooks/useTextSettings';
import { usePhoneErrorText } from './PhoneSection';

export interface TextSettingsSectionProps {
  load: TextSettingsLoad;
  busy: boolean;
  error: string | undefined;
  onViber: (on: boolean) => void;
  onStopped: (stopped: boolean) => void;
  onRetry: () => void;
}

/** The Viber opt-in as a switch: the state is in words and in the frame, the whole row is the tap target. */
function ViberSwitch({
  checked,
  disabled,
  onChange,
}: {
  checked: boolean;
  disabled: boolean;
  onChange: (on: boolean) => void;
}) {
  const { t } = useI18n();
  const colors = useColors();
  const label = t('phone.viber.label');
  return (
    <Tap
      testID="phone-viber"
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityState={{ checked, disabled }}
      aria-checked={checked}
      disabled={disabled}
      onPress={() => onChange(!checked)}
      style={{
        minHeight: size.touchTarget,
        padding: space.md,
        borderRadius: radius.input,
        borderWidth: checked ? stroke.strong : stroke.regular,
        borderColor: checked ? colors.brand : colors.outline,
        backgroundColor: colors.surface,
        opacity: disabled ? 0.5 : 1,
      }}
    >
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: space.md }}>
        <Text variant="answer">{label}</Text>
        <Text variant="label" color={checked ? colors.brand : colors.textSecondary}>
          {t(checked ? 'phone.on' : 'phone.off')}
        </Text>
      </View>
    </Tap>
  );
}

/** "Viber" and "Stop texts" (AF21): both need a confirmed number; the server keeps the state. */
export function TextSettingsSection({
  load,
  busy,
  error,
  onViber,
  onStopped,
  onRetry,
}: TextSettingsSectionProps) {
  const { t } = useI18n();
  const colors = useColors();
  const errorText = usePhoneErrorText();
  if (load.status === 'hidden') return null;
  const ready = load.status === 'ready';
  const settings = ready ? load.settings : undefined;
  const hasPhone = settings?.hasPhone === true;
  return (
    <View style={{ gap: space.md }} testID="phone-texts-section">
      <Text variant="label" color={colors.textSecondary} accessibilityRole="header">
        {t('phone.viber.title')}
      </Text>
      <Text>{t('phone.viber.intro')}</Text>
      {load.status === 'loading' ? (
        <ActivityIndicator color={colors.brand} accessibilityLabel={t('common.loading')} />
      ) : null}
      {load.status === 'error' ? (
        <View style={{ gap: space.sm }}>
          <Text color={colors.error} accessibilityRole="alert" testID="phone-texts-load-error">
            {t('phone.texts.loadFailed')}
          </Text>
          <LinkButton testID="phone-texts-retry" label={t('common.tryAgain')} onPress={onRetry} />
        </View>
      ) : null}
      {settings ? (
        <>
          <ViberSwitch
            checked={settings.viberOptIn}
            disabled={!hasPhone || busy}
            onChange={onViber}
          />
          {!hasPhone ? (
            <Text variant="caption" color={colors.textSecondary} testID="phone-viber-needs">
              {t('phone.viber.needsPhone')}
            </Text>
          ) : null}
          <Text variant="label" color={colors.textSecondary} accessibilityRole="header">
            {t('phone.stop.title')}
          </Text>
          <Text>{t('phone.stop.intro')}</Text>
          {settings.stopped ? (
            <Text testID="phone-stopped-note">{t('phone.stop.stoppedNote')}</Text>
          ) : null}
          <SecondaryButton
            testID="phone-stop"
            label={t(settings.stopped ? 'phone.stop.allow' : 'phone.stop.stop')}
            disabled={!hasPhone || busy}
            onPress={() => onStopped(!settings.stopped)}
          />
          {!hasPhone ? (
            <Text variant="caption" color={colors.textSecondary} testID="phone-stop-needs">
              {t('phone.stop.needsPhone')}
            </Text>
          ) : null}
        </>
      ) : null}
      {error ? (
        <Text color={colors.error} accessibilityRole="alert" testID="phone-texts-error">
          {errorText(error)}
        </Text>
      ) : null}
    </View>
  );
}
