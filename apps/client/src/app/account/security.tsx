import { Redirect, useLocalSearchParams } from 'expo-router';

/**
 * Where identity-service sends the browser after linking Google, and where its security e-mails point
 * (`<web>/account/security?google=...`). The security settings live on the account screen; the query goes
 * with it and is cleared there.
 */
export default function AccountSecurityRoute() {
  const { google } = useLocalSearchParams<{ google?: string }>();
  return <Redirect href={{ pathname: '/account', params: google ? { google } : {} }} />;
}
