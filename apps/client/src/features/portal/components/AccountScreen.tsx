import { View } from 'react-native';
import { SignOutAction } from '../../../components/SignOutAction';
import { Card, SecondaryButton, Text } from '../../../components/ui';
import { useAuth, useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import { FirmFrame } from '../../firm/components/FirmParts';
import { useCopy } from '../../../i18n/useCopy';
import { WorkspaceSwitcher } from '../../workspace/components/WorkspaceSwitcher';
import { useLoad } from '../../../api/query/useLoad';
import { usePortal } from '../hooks/PortalProvider';
import { NoticesEntry } from '../../portalNotices/components/NoticesEntry';
import { NewsConsentSection } from '../../journey/components/NewsConsentSection';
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
    <FirmFrame scroll title={copyOf('portal.tab.account')}>
      <PortalGate load={state} name="account" onRetry={reload}>
        {(account) => {
          const entityNames = entities.map((e) => e.name).join(', ');
          // a card with no value in it would be an empty box with no name: leave it out
          if (!account.displayName && !account.firmName && !entityNames) return null;
          return (
            <Card>
              <View style={{ gap: space.sm }} testID="account">
                <Row label={copyOf('portal.account.name')} value={account.displayName} />
                <Row label={copyOf('portal.account.firm')} value={account.firmName} />
                <Row label={copyOf('portal.account.entities')} value={entityNames} />
              </View>
            </Card>
          );
        }}
      </PortalGate>
      <PaymentMethodsSection />
      <NewsConsentSection />
      <NoticesEntry />
      <WorkspaceSwitcher />
      <ComingSoon name="colleagues" />
      <SecondaryButton testID="language" label={t('lang.switch')} onPress={toggle} />
      <SignOutAction
        link
        testID="sign-out"
        label={copyOf('firm.more.signOut')}
        onSignOut={() => void signOut()}
      />
    </FirmFrame>
  );
}
