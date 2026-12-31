import { Platform } from 'react-native';
import { palette, space } from '../theme/tokens';

/**
 * Print styles of the web app (R06). The review screen prints as a clean A4 summary: navigation,
 * buttons, banners and the guide are hidden, colours are ink on paper whatever the theme, every
 * scroll area is opened up so nothing is cut at the window's edge, and a section never splits
 * across pages. Elements opt in with the markers below (react-native-web writes `dataSet` as
 * `data-*` attributes), so a screen decides for itself what is chrome.
 */

/** Marker props, spread onto a View: `<View {...printHide}>`. */
export const printHide = { dataSet: { print: 'hide' } } as Record<string, unknown>;
export const printOnly = { dataSet: { print: 'only' } } as Record<string, unknown>;
export const printSection = { dataSet: { print: 'section' } } as Record<string, unknown>;
export const printStack = { dataSet: { print: 'stack' } } as Record<string, unknown>;
export const printBreak = { dataSet: { print: 'break' } } as Record<string, unknown>;
/** The page body of a printable screen: scroll areas inside it are opened up. */
export const printPage = { dataSet: { print: 'page' } } as Record<string, unknown>;

const ink = palette.light.text;
const paper = palette.light.surface;
const MARGIN_MM = 16;

/** The whole stylesheet, built from tokens; part of the page `web/page.ts` writes to `public/index.html`. */
export function printCss(): string {
  return `
[data-print="only"] { display: none !important; }
@media print {
  @page { size: A4 portrait; margin: ${MARGIN_MM}mm; }
  html, body, #root { height: auto !important; min-height: 0 !important; overflow: visible !important;
    background: ${paper} !important; color: ${ink} !important; }
  body * { color: ${ink} !important; box-shadow: none !important; text-shadow: none !important;
    -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  [data-print="hide"], nav, [role="tablist"], [role="navigation"], [role="banner"], button,
  [role="button"], [role="link"], [role="checkbox"], [role="switch"], a[href], input, textarea, select,
  [data-testid^="guide"] { display: none !important; }
  [data-print="only"] { display: flex !important; flex-direction: column !important; }
  [data-print="page"], [data-print="page"] * { height: auto !important; max-height: none !important;
    overflow: visible !important; position: static !important; }
  [data-print="page"] { display: block !important; width: 100% !important; max-width: none !important;
    padding: 0 !important; }
  *:has([data-print="page"]) { height: auto !important; max-height: none !important; overflow: visible !important;
    position: static !important; display: block !important; background: transparent !important; }
  [data-print="page"] > * { padding-right: 0 !important; }
  [data-print="stack"] { flex-direction: column !important; }
  [data-print="stack"] > * { flex: none !important; width: 100% !important; }
  [data-print="page"] [data-print="section"], [data-print="page"] [data-testid^="card-"],
  [data-print="page"] [data-testid^="warning-"], [data-print="page"] [data-testid="review-result"] { break-inside: avoid; page-break-inside: avoid;
    margin-bottom: ${space.lg}px; }
  [data-print="break"] { break-before: page; page-break-before: always; }
}`;
}

/** Whether this build can open the browser's print dialog. */
export const canPrint = Platform.OS === 'web';

/** Opens the print dialog; does nothing on a phone. */
export function printThePage(): void {
  if (Platform.OS === 'web' && typeof window !== 'undefined') window.print();
}
