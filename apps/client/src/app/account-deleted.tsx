import { useRouter } from 'expo-router';
import { LinkButton, Screen, Text } from '../components/ui';
import { useI18n } from '../providers';

/** Shown once after the account was deleted; the person is already signed out. */
export default function AccountDeleted() {
  const { t } = useI18n();
  const router = useRouter();
  return (
    <Screen
      footer={
        <LinkButton
          testID="deleted-home"
          label={t('account.home')}
          onPress={() => router.replace('/')}
        />
      }
    >
      <Text variant="question" accessibilityRole="header" testID="deleted-title">
        {t('account.deleted.title')}
      </Text>
      <Text testID="deleted-body">{t('account.deleted.body')}</Text>
    </Screen>
  );
}
