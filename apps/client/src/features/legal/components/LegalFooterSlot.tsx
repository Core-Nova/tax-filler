import { usePathname } from 'expo-router';
import { useWindowDimensions } from 'react-native';
import { hidesLegalFooter } from '../model/footerVisibility';
import { LegalFooter } from './LegalFooter';

/** The footer at the foot of the app, except under the phone's tab bars (the More views hold the links there). */
export function LegalFooterSlot() {
  const pathname = usePathname();
  const { width } = useWindowDimensions();
  return hidesLegalFooter(pathname, width) ? null : <LegalFooter />;
}
