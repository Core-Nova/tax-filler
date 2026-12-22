import { Stack } from 'expo-router';

/** Her return with the firm (AF57 questionnaire and review); reached from Home, not from the tab bar. */
export default function PortalReturnLayout() {
  return <Stack screenOptions={{ headerShown: false }} />;
}
