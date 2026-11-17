import { type Href, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { FinishReturnButton } from '../features/finish/components/FinishReturnButton';
import { Card, LinkButton, PrimaryButton, Screen, SecondaryButton, Text } from '../components/ui';
import type { MessageKey } from '../i18n/messages';
import { useAuth, useColors, useI18n } from '../providers';
import { space } from '../theme/tokens';

export default function Index() {
  const { state, signIn, signOut, reload, api } = useAuth();
  const { t, toggle } = useI18n();
  const colors = useColors();
  const router = useRouter();
  const [hasCase, setHasCase] = useState(false);
  const [caseId, setCaseId] = useState<string | undefined>(undefined);
  const signedIn = state.status === 'signedIn';
  useEffect(() => {
    if (!signedIn) return;
    api
      .listCases()
      .then((cases) => {
        setHasCase(cases.length > 0);
        setCaseId(cases[0]?.id);
      })
      .catch(() => setHasCase(false));
  }, [signedIn, api]);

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
      <Screen
        footer={
          <>
            <PrimaryButton
              testID="start-interview"
              label={hasCase ? t('home.continue') : t('home.start')}
              onPress={() => router.push('/interview' as Href)}
            />
            <SecondaryButton
              testID="open-documents"
              label={t('home.documents')}
              onPress={() => router.push('/documents' as Href)}
            />
            {hasCase && caseId ? <FinishReturnButton caseId={caseId} /> : null}
            <LinkButton
              testID="sign-out"
              label={t('home.signOut')}
              onPress={() => void signOut()}
            />
          </>
        }
      >
        <Text variant="question" accessibilityRole="header" testID="home-title">
          {t('home.title')}
        </Text>
        <Card>
          <Text variant="label" color={colors.textSecondary}>
            {t('home.signedInAs')}
          </Text>
          <Text variant="body" testID="user-id">
            {state.me.id}
          </Text>
          <Text variant="label" color={colors.textSecondary} style={{ marginTop: space.sm }}>
            {t('home.role')}
          </Text>
          {state.me.roles.map((role) => (
            <Text key={role} variant="answer" testID={`role-${role}`}>
              {t(`home.role.${role}` as MessageKey) ?? role}
            </Text>
          ))}
        </Card>
        <LinkButton label={t('lang.switch')} onPress={toggle} testID="lang-switch" />
      </Screen>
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
