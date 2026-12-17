import { View } from 'react-native';
import { Card, LinkButton, SecondaryButton, Text } from '../../../components/ui';
import { useAuth, useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import { FirmFrame } from '../../firm/components/FirmParts';
import { useCopy } from '../../firm/hooks/useCopy';
import { WorkspaceSwitcher } from '../../workspace/components/WorkspaceSwitcher';
import { useLoad } from '../../firm/hooks/useLoad';
import { usePortal } from '../hooks/PortalProvider';
import { PaymentMethodsSection } from './PaymentMethodsSection';
import { ComingSoon, PortalGate } from './PortalParts';

function Row({ label, value }: { label: string; value: string | undefined }) {
  const colors = useColors();
  if (!value) return null;
  return (
    <View style={{ gap: 2 }}>
      <Text variant="caption" color={colors.textSecondary}>
        {label}
      </Text>
      <Text>{value}</Text>
    </View>
  );
}

/**
 * The Account tab: who is signed in, the firm, the entities, the saved payment methods (AF40), language and sign out;
 * colleagues come later.
 */
export function AccountScreen() {
  const { api, entities } = usePortal();
  const { signOut } = useAuth();
  const { t, toggle, lang } = useI18n();
  const copyOf = useCopy();
  const { state, reload } = useLoad(() => api.account(), lang);
  return (
    <FirmFrame title={copyOf('portal.tab.account')}>
      <PortalGate load={state} name="account" onRetry={reload}>
        {(account) => (
          <Card>
            <View style={{ gap: space.sm }} testID="account">
              <Row label={copyOf('portal.account.name')} value={account.displayName} />
              <Row label={copyOf('portal.account.firm')} value={account.firmName} />
              <Row
                label={copyOf('portal.account.entities')}
                value={entities.map((e) => e.name).join(', ')}
              />
            </View>
          </Card>
        )}
      </PortalGate>
      <PaymentMethodsSection />
      <WorkspaceSwitcher />
      <ComingSoon name="colleagues" />
      <SecondaryButton testID="language" label={t('lang.switch')} onPress={toggle} />
      <LinkButton
        testID="sign-out"
        label={copyOf('firm.more.signOut')}
        onPress={() => void signOut()}
      />
    </FirmFrame>
  );
}
