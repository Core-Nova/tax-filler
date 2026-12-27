import { Stack } from 'expo-router';

/** The firm's month and each company's month are stack screens, so Back returns to the list. */
export default function FirmPayrollLayout() {
  return <Stack screenOptions={{ headerShown: false }} />;
}
