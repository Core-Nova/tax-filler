import { Stack } from 'expo-router';

/** A tax year is a stack screen, so Back returns to the client. */
export default function FirmCorporateLayout() {
  return <Stack screenOptions={{ headerShown: false }} />;
}
