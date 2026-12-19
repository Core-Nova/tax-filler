import { useCallback, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { PrimaryButton, SecondaryButton, Text } from '../../../components/ui';
import { usePlatform } from '../../../platform';
import { useAuth, useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import { canOfferBiometrics } from '../model/lockPolicy';

const FILL = StyleSheet.absoluteFill;

/** What the app switcher shows: no content, only the name. */
function PrivacyCover() {
  const colors = useColors();
  const { t } = useI18n();
  return (
    <View
      testID="privacy-cover"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[
        FILL,
        { backgroundColor: colors.background, alignItems: 'center', justifyContent: 'center' },
      ]}
    >
      <Text variant="question" accessibilityRole="header">
        {t('lock.appName')}
      </Text>
    </View>
  );
}

/** Asks for the biometric check; true on success. Never throws (the adapter answers false instead). */
function useBiometricUnlock(onUnlocked: () => void, active: boolean) {
  const { biometrics } = usePlatform();
  const { t } = useI18n();
  const [enrolled, setEnrolled] = useState(false);
  const [failed, setFailed] = useState(false);
  const unlock = useCallback(async () => {
    const ok = await biometrics.authenticate(t('lock.reason'));
    setFailed(!ok);
    if (ok) onUnlocked();
  }, [biometrics, t, onUnlocked]);
  useEffect(() => {
    if (!active) return;
    void biometrics.isEnrolled().then(async (yes) => {
      setEnrolled(yes);
      if (yes) await unlock();
    });
  }, [active, biometrics, unlock]);
  return { enrolled, failed, unlock };
}

function LockScreen({
  onUnlocked,
  onSignedOut,
}: {
  onUnlocked: () => void;
  onSignedOut: () => void;
}) {
  const colors = useColors();
  const { t } = useI18n();
  const { signOut } = useAuth();
  const { biometrics } = usePlatform();
  const { enrolled, failed, unlock } = useBiometricUnlock(onUnlocked, true);
  const canUnlock = canOfferBiometrics(biometrics.available, enrolled);
  const signInAgain = useCallback(() => {
    void signOut().then(onSignedOut);
  }, [signOut, onSignedOut]);
  return (
    <View
      testID="app-lock"
      style={[
        FILL,
        {
          backgroundColor: colors.background,
          justifyContent: 'center',
          padding: space.xl,
          gap: space.md,
        },
      ]}
    >
      <Text variant="question" accessibilityRole="header">
        {t('lock.title')}
      </Text>
      <Text>{t('lock.body')}</Text>
      {failed ? <Text accessibilityRole="alert">{t('lock.failed')}</Text> : null}
      {canUnlock ? (
        <PrimaryButton
          testID="lock-unlock"
          label={t('lock.unlock')}
          onPress={() => void unlock()}
        />
      ) : (
        <Text testID="lock-not-enrolled">{t('lock.notEnrolled')}</Text>
      )}
      <SecondaryButton testID="lock-sign-in" label={t('lock.signInAgain')} onPress={signInAgain} />
    </View>
  );
}

/** The cover for the app switcher, or the lock screen; nothing when neither applies. The lock screen wins: it is itself free of personal data. */
export function AppLockOverlay({
  covered,
  locked,
  onUnlocked,
  onSignedOut,
}: {
  covered: boolean;
  locked: boolean;
  onUnlocked: () => void;
  onSignedOut: () => void;
}) {
  // the lock screen shows no personal data, so it stays up while the system's biometric prompt makes the app inactive
  if (locked) return <LockScreen onUnlocked={onUnlocked} onSignedOut={onSignedOut} />;
  return covered ? <PrivacyCover /> : null;
}
