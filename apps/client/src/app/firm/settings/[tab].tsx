import { Redirect, useLocalSearchParams } from 'expo-router';
import { SettingsTabScreen } from '../../../features/firm/components/SettingsTabs';
import { parseTab } from '../../../features/firm/model/tabAreas';

/** `/firm/settings/<tab>` (AF49); anything else goes to the area's own page. */
export default function FirmSettingsTab() {
  const { tab } = useLocalSearchParams<{ tab?: string }>();
  const parsed = parseTab('settings', tab);
  if (!parsed) return <Redirect href="/firm/settings" />;
  return <SettingsTabScreen tab={parsed} />;
}
