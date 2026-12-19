import { type Href, Redirect } from 'expo-router';
import type { ReactNode } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { useColors } from '../../../providers';
import { useHttpFirmApi } from '../hooks/FirmProvider';
import { useCopy } from '../../../i18n/useCopy';
import { useFirmAccess } from '../hooks/useFirmAccess';

/**
 * Sits between sign-in and the taxpayer home: a firm member goes to the firm tabs, everyone else (and anyone when
 * the BFF cannot say) sees `children`, the taxpayer app as before.
 */
export function FirmEntry({ children }: { children: ReactNode }) {
  const colors = useColors();
  const copyOf = useCopy();
  const access = useFirmAccess(useHttpFirmApi());
  if (access.status === 'member') return <Redirect href={'/firm' as Href} />;
  if (access.status === 'loading') {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator color={colors.brand} accessibilityLabel={copyOf('firm.loading')} />
      </View>
    );
  }
  return <>{children}</>;
}
