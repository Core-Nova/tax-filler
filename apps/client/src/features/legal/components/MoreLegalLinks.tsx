import { showsLegalLinksInMore } from '../model/footerVisibility';

import { LegalLinks } from './LegalLinks';

/** The legal links at the foot of a More view: shown below the desktop width, where the app-wide footer is left out (MB14). */
export function MoreLegalLinks({ width }: { readonly width: number }) {
  return showsLegalLinksInMore(width) ? <LegalLinks /> : null;
}
