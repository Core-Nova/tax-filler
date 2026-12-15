import { Redirect, useLocalSearchParams } from 'expo-router';

/**
 * Where identity-service sends the browser after linking Google (`?google=...`) or after confirming with Google
 * before a deletion (`?deletion=...`), and where its security e-mails point. The security settings live on the
 * account screen; the query goes with it and is cleared there.
 */
export default function AccountSecurityRoute() {
  const { google, deletion } = useLocalSearchParams<{ google?: string; deletion?: string }>();
  const params = { ...(google ? { google } : {}), ...(deletion ? { deletion } : {}) };
  return <Redirect href={{ pathname: '/account', params }} />;
}
