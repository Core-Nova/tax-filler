import { Stack } from 'expo-router';

/** The firm's month and each company's books are stack screens, so Back returns to the list. */
export default function FirmBooksLayout() {
  return <Stack screenOptions={{ headerShown: false }} />;
}
