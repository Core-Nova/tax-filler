import { useLocalSearchParams } from 'expo-router';
import { SignUpScreen } from '../../../features/publicPage';

/** The sign-up from a firm.s public page; no sign-in needed (AF56). */
export default function FirmSignUp() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  return <SignUpScreen slug={slug} />;
}
