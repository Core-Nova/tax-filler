import { View } from 'react-native';
import { LinkButton, Text } from '../../../components/ui';
import { useAuth, useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import { dismissWorkspaceGone, useWorkspaceGone } from '../model/gone';

/** One plain sentence above the person's own pages after a firm workspace was taken away (V48). */
export function WorkspaceGoneNotice() {
  const gone = useWorkspaceGone();
  const { state } = useAuth();
  const { t } = useI18n();
  const colors = useColors();
  if (!gone || state.status !== 'signedIn') return null;
  return (
    <View
      testID="workspace-gone"
      style={{ backgroundColor: colors.surface, padding: space.md, gap: space.xs }}
    >
      <Text accessibilityRole="alert">{t('workspace.gone')}</Text>
      <LinkButton
        testID="workspace-gone-close"
        align="flex-start"
        label={t('workspace.gone.close')}
        onPress={dismissWorkspaceGone}
      />
    </View>
  );
}
