import { ScrollView, View } from 'react-native';
import { LinkButton, Screen, SecondaryButton, Text } from '../../../components/ui';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import type { DeletionStep } from '../hooks/useAccountDeletion';
import type { ExportState } from '../hooks/useDataExport';
import type { SessionsState } from '../hooks/useSessions';
import { DeleteSection } from './DeleteSection';
import { ExportSection } from './ExportSection';
import type { GoogleNotice } from '../model/signIn';
import { GoogleNoticeBanner } from './GoogleNoticeBanner';
import { SessionsSection } from './SessionsSection';
import { SignInMethodsSection, type SignInMethodsProps } from './SignInMethodsSection';

export interface AccountViewProps {
  sessions: {
    state: SessionsState;
    busy: string | null;
    error: string | undefined;
    onSignOut: (id: string) => void;
    onSignOutAll: () => void;
    onRetry: () => void;
  };
  signIn: SignInMethodsProps;
  /** The one-time result of linking Google, from the return address. */
  notice: { value: GoogleNotice | undefined; onDismiss: () => void };
  data: { state: ExportState; onStart: () => void };
  deletion: {
    step: DeletionStep;
    password: string;
    error: string | undefined;
    onPassword: (value: string) => void;
    onOpen: () => void;
    onCancel: () => void;
    onConfirm: () => void;
  };
  onHome: () => void;
  /** Opens "Who saw my data". */
  onDataAccess: () => void;
}

/** "Who saw my data": a short line and the way to the list. */
function DataAccessSection({ onOpen }: { onOpen: () => void }) {
  const { t } = useI18n();
  const colors = useColors();
  return (
    <View style={{ gap: space.md }} testID="access-section">
      <Text variant="label" color={colors.textSecondary} accessibilityRole="header">
        {t('account.access.title')}
      </Text>
      <Text>{t('account.access.intro')}</Text>
      <SecondaryButton
        testID="open-data-access"
        label={t('account.access.open')}
        onPress={onOpen}
      />
    </View>
  );
}

/** The account and privacy screen: devices, "Download my data", "Who saw my data", "Delete my account". Separate from the route so a test can render it. */
export function AccountView({
  sessions,
  signIn,
  notice,
  data,
  deletion,
  onHome,
  onDataAccess,
}: AccountViewProps) {
  const { t } = useI18n();
  return (
    <Screen
      footer={<LinkButton testID="account-home" label={t('account.home')} onPress={onHome} />}
    >
      <ScrollView contentContainerStyle={{ gap: space.xl, paddingBottom: space.xl }}>
        <Text variant="question" accessibilityRole="header" testID="account-title">
          {t('account.title')}
        </Text>
        <GoogleNoticeBanner {...notice} />
        <SignInMethodsSection {...signIn} />
        <SessionsSection {...sessions} />
        <ExportSection {...data} />
        <DataAccessSection onOpen={onDataAccess} />
        <DeleteSection {...deletion} />
      </ScrollView>
    </Screen>
  );
}
