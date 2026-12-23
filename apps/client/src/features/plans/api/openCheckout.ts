import { Linking, Platform } from 'react-native';

/** Only a provider page over https (or a local development address) is opened; anything else is ignored. */
export function isCheckoutUrl(url: string): boolean {
  try {
    const u = new URL(url);
    if (u.protocol === 'https:') return true;
    return u.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(u.hostname);
  } catch {
    return false;
  }
}

/**
 * Sends the person to the payment provider's page (V31): the web app leaves for it in the same window (the provider
 * sends the person back to `/account?payment=…`), the phone app opens it in the system browser. Card data is typed only
 * on that page. Answers false when the address is not one to open.
 */
export async function openCheckout(url: string): Promise<boolean> {
  if (!isCheckoutUrl(url)) return false;
  if (Platform.OS === 'web') {
    window.location.assign(url);
    return true;
  }
  await Linking.openURL(url);
  return true;
}
