import { type Href, Redirect } from 'expo-router';
import type { ReactNode } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { useBootstrapPart } from '../../../api/query/bootstrap';
import { useColors } from '../../../providers';
import { useCopy } from '../../../i18n/useCopy';
import { useHttpPortalApi } from '../hooks/PortalProvider';
import { usePortalAccess } from '../hooks/usePortalAccess';

/**
 * Sits after `FirmEntry`: a portal contact goes to the portal tabs, everyone else (and anyone when the BFF cannot
 * say) sees `children`, the taxpayer app as before.
 */
export function PortalEntry({ children }: { children: ReactNode }) {
  const colors = useColors();
  const copyOf = useCopy();
  // the bootstrap answer (GQ06) says who is a contact; the home endpoint is asked only when it could not
  const known = useBootstrapPart('portal');
  const access = usePortalAccess(useHttpPortalApi(), known === undefined);
  const status = known ? (known.status === 'ok' ? 'contact' : 'none') : access.status;
  if (status === 'contact') return <Redirect href={'/portal' as Href} />;
  if (status === 'loading') {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator color={colors.brand} accessibilityLabel={copyOf('firm.loading')} />
      </View>
    );
  }
  return <>{children}</>;
}
