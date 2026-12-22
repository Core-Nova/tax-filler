import { Stack } from 'expo-router';

/** The list, a new proposal and each proposal's page are stack screens, so Back returns to the list. */
export default function FirmProposalsLayout() {
  return <Stack screenOptions={{ headerShown: false }} />;
}
