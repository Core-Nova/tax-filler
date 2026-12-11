import { type Href, Redirect } from 'expo-router';
import type { ReactNode } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { useColors } from '../../../providers';
import { useCopy } from '../../firm/hooks/useCopy';
import { useHttpPortalApi } from '../hooks/PortalProvider';
import { usePortalAccess } from '../hooks/usePortalAccess';

/**
 * Sits after `FirmEntry`: a portal contact goes to the portal tabs, everyone else (and anyone when the BFF cannot
 * say) sees `children`, the taxpayer app as before.
 */
export function PortalEntry({ children }: { children: ReactNode }) {
  const colors = useColors();
  const copyOf = useCopy();
  const access = usePortalAccess(useHttpPortalApi());
  if (access.status === 'contact') return <Redirect href={'/portal' as Href} />;
  if (access.status === 'loading') {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator color={colors.brand} accessibilityLabel={copyOf('firm.loading')} />
      </View>
    );
  }
  return <>{children}</>;
}
