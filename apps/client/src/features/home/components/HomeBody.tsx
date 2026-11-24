import {
  Card,
  LinkButton,
  PrimaryButton,
  Screen,
  SecondaryButton,
  Text,
} from '../../../components/ui';
import type { MessageKey } from '../../../i18n/messages';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import { hasStarted, type HomeData } from '../model/home';
import { HomeStages } from './HomeStages';

/** What the signed-in home shows; separate from the route so a test can render it with data. */
export function HomeBody({
  me,
  home,
  onContinue,
  onDocuments,
  onAccount,
  onSignOut,
  onToggleLang,
}: {
  me: { id: string; roles: string[] };
  home: HomeData | null;
  onContinue: () => void;
  onDocuments: () => void;
  onAccount: () => void;
  onSignOut: () => void;
  onToggleLang: () => void;
}) {
  const { t } = useI18n();
  const colors = useColors();
  return (
    <Screen
      footer={
        <>
          <PrimaryButton
            testID="start-interview"
            label={hasStarted(home) ? t('home.continue') : t('home.start')}
            onPress={onContinue}
          />
          <SecondaryButton
            testID="open-documents"
            label={t('home.documents')}
            onPress={onDocuments}
          />
          <LinkButton testID="open-account" label={t('home.account')} onPress={onAccount} />
          <LinkButton testID="sign-out" label={t('home.signOut')} onPress={onSignOut} />
        </>
      }
    >
      <Text variant="question" accessibilityRole="header" testID="home-title">
        {t('home.title')}
      </Text>
      {home ? <HomeStages stages={home.stages} /> : null}
      <Card>
        <Text variant="label" color={colors.textSecondary}>
          {t('home.signedInAs')}
        </Text>
        <Text variant="body" testID="user-id">
          {me.id}
        </Text>
        <Text variant="label" color={colors.textSecondary} style={{ marginTop: space.sm }}>
          {t('home.role')}
        </Text>
        {me.roles.map((role) => (
          <Text key={role} variant="answer" testID={`role-${role}`}>
            {t(`home.role.${role}` as MessageKey) ?? role}
          </Text>
        ))}
      </Card>
      <LinkButton label={t('lang.switch')} onPress={onToggleLang} testID="lang-switch" />
    </Screen>
  );
}
