import { Stack } from 'expo-router';

/**
 * The tabs of the area are stack screens, so each tab is its own history entry (Back goes from one tab to the one
 * before). As one screen of the firm Tabs navigator a tab change would only change the route's parameter, which the
 * browser records as a replaced entry.
 */
export default function FirmSettingsLayout() {
  return <Stack screenOptions={{ headerShown: false }} />;
}
