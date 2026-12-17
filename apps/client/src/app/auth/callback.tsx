import { Redirect } from 'expo-router';

/**
 * Where identity sends the phone's browser back after sign-in (`taxfiller://auth/callback?code=...`, G10). The system
 * browser session hands the address to the sign-in flow itself; on Android the router may see it too. This screen reads
 * nothing from it and goes home.
 */
export default function AuthCallback() {
  return <Redirect href="/" />;
}
