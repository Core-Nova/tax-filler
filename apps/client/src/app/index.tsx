import { useRouter } from 'expo-router';
import { ActivityIndicator, View } from 'react-native';
import { FirmEntry } from '../features/firm/components/FirmEntry';
import { PortalEntry } from '../features/portal/components/PortalEntry';
import { SignedInHome } from '../features/home/components/SignedInHome';
import { LinkButton, PrimaryButton, Screen, Text } from '../components/ui';
import { useAuth, useColors, useI18n } from '../providers';
import { space } from '../theme/tokens';

export default function Index() {
  const { state, signIn, reload } = useAuth();
  const { t, toggle } = useI18n();
  const colors = useColors();
  const router = useRouter();
  if (state.status === 'loading') {
    return (
      <Screen>
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <ActivityIndicator color={colors.brand} accessibilityLabel={t('common.loading')} />
        </View>
      </Screen>
    );
  }

  if (state.status === 'error') {
    return (
      <Screen footer={<PrimaryButton label={t('common.tryAgain')} onPress={() => void reload()} />}>
        <Text variant="title" accessibilityRole="header">
          {t('error.network')}
        </Text>
      </Screen>
    );
  }

  if (state.status === 'signedIn') {
    return (
      <FirmEntry>
        <PortalEntry>
          <SignedInHome me={state.me} />
        </PortalEntry>
      </FirmEntry>
    );
  }

  return (
    <Screen
      footer={
        <>
          <PrimaryButton testID="sign-in" label={t('welcome.signIn')} onPress={signIn} />
          <LinkButton
            testID="go-sign-up"
            label={t('welcome.signUp')}
            onPress={() => router.push('/sign-up')}
          />
          <LinkButton
            testID="go-forgot-password"
            label={t('welcome.forgot')}
            onPress={() => router.push('/forgot-password')}
          />
        </>
      }
    >
      <Text variant="label" color={colors.brand}>
        {t('app.name')}
      </Text>
      <Text variant="question" accessibilityRole="header" testID="welcome-title">
        {t('welcome.title')}
      </Text>
      <View style={{ gap: space.md }}>
        <Text>{t('welcome.line1')}</Text>
        <Text>{t('welcome.line2')}</Text>
        <Text>{t('welcome.line3')}</Text>
      </View>
      <LinkButton label={t('lang.switch')} onPress={toggle} testID="lang-switch" />
    </Screen>
  );
}
