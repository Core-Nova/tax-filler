import { Linking } from 'react-native';

/**
 * Opens an address outside the app: the payment provider's checkout page. The app never sees card data; the
 * provider's page (or its payment sheet) takes it. Only https addresses are opened.
 */
export async function openCheckout(url: string): Promise<boolean> {
  if (!url.startsWith('https://')) return false;
  await Linking.openURL(url);
  return true;
}
