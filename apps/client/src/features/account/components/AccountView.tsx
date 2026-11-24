import { ScrollView } from 'react-native';
import { LinkButton, Screen, Text } from '../../../components/ui';
import { useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import type { DeletionStep } from '../hooks/useAccountDeletion';
import type { ExportState } from '../hooks/useDataExport';
import type { SessionsState } from '../hooks/useSessions';
import { DeleteSection } from './DeleteSection';
import { ExportSection } from './ExportSection';
import { SessionsSection } from './SessionsSection';

export interface AccountViewProps {
  sessions: {
    state: SessionsState;
    busy: string | null;
    error: string | undefined;
    onSignOut: (id: string) => void;
    onSignOutAll: () => void;
    onRetry: () => void;
  };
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
}

/** The account and privacy screen: devices, "Download my data", "Delete my account". Separate from the route so a test can render it. */
export function AccountView({ sessions, data, deletion, onHome }: AccountViewProps) {
  const { t } = useI18n();
  return (
    <Screen
      footer={<LinkButton testID="account-home" label={t('account.home')} onPress={onHome} />}
    >
      <ScrollView contentContainerStyle={{ gap: space.xl, paddingBottom: space.xl }}>
        <Text variant="question" accessibilityRole="header" testID="account-title">
          {t('account.title')}
        </Text>
        <SessionsSection {...sessions} />
        <ExportSection {...data} />
        <DeleteSection {...deletion} />
      </ScrollView>
    </Screen>
  );
}
