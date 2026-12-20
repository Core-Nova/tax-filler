import { breakpoints } from '../../../theme/tokens';

/** The areas whose phone layout has a bottom tab bar and a More view that carries the legal links (MB14). */
const TAB_AREAS = ['/firm', '/portal'] as const;

const inArea = (pathname: string, area: string): boolean =>
  pathname === area || pathname.startsWith(`${area}/`);

/** True when the app-wide footer is left out: a firm or portal screen below the desktop width (bottom tab bar). */
export function hidesLegalFooter(pathname: string, width: number): boolean {
  return width < breakpoints.desktop && TAB_AREAS.some((area) => inArea(pathname, area));
}

/** True when a More view shows the legal links itself: below the desktop width, where the footer is left out. */
export const showsLegalLinksInMore = (width: number): boolean => width < breakpoints.desktop;
