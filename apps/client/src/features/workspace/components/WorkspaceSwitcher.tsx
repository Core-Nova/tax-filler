import { View } from 'react-native';
import { Card, SecondaryButton, Text } from '../../../components/ui';
import { useAuth, useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import { ChipButton } from '../../firm/components/FirmParts';
import { useWorkspaces } from '../hooks/useWorkspaces';
import { isSwitchable, nameOf } from '../model/workspaces';

/**
 * Choose between the firms and client portals the person can open. Shown only when there is more than one; a switch
 * renews the session, drops what the previous workspace loaded and opens the other one (firm tabs or portal tabs).
 */
export function WorkspaceSwitcher() {
  const { t, errorText } = useI18n();
  const colors = useColors();
  const { signIn } = useAuth();
  const { items, switching, errorCode, signInAgain, switchTo } = useWorkspaces();
  if (!isSwitchable(items)) return null;
  return (
    <Card>
      <View style={{ gap: space.sm }} testID="workspace-switcher">
        <Text variant="answer" accessibilityRole="header" aria-level={2}>
          {t('workspace.title')}
        </Text>
        <Text variant="caption" color={colors.textSecondary}>
          {t('workspace.note')}
        </Text>
        {items.map((workspace) => (
          <View
            key={workspace.firmId}
            style={{ gap: space.xs }}
            testID={`workspace-${workspace.firmId}`}
          >
            <Text variant="answer">{nameOf(workspace, t('workspace.unnamed'))}</Text>
            <Text color={colors.textSecondary}>
              {t(workspace.kind === 'portal' ? 'workspace.kind.portal' : 'workspace.kind.firm')}
            </Text>
            {workspace.active ? (
              <Text color={colors.textSecondary} testID={`workspace-current-${workspace.firmId}`}>
                {t('workspace.current')}
              </Text>
            ) : (
              <ChipButton
                testID={`workspace-open-${workspace.firmId}`}
                label={switching === workspace.firmId ? t('common.loading') : t('workspace.open')}
                disabled={switching !== null}
                onPress={() => void switchTo(workspace)}
              />
            )}
          </View>
        ))}
        {errorCode ? (
          <Text color={colors.error} accessibilityRole="alert" testID="workspace-error">
            {errorText(errorCode)}
          </Text>
        ) : null}
        {signInAgain ? (
          <>
            <Text accessibilityRole="alert" testID="workspace-sign-in-note">
              {t('workspace.signInAgain')}
            </Text>
            <SecondaryButton
              testID="workspace-sign-in"
              label={t('workspace.signInButton')}
              onPress={signIn}
            />
          </>
        ) : null}
      </View>
    </Card>
  );
}
