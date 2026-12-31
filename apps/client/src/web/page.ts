import { palette } from '../theme/tokens';
import { printCss } from './print';

/**
 * The web page around the app, as `public/index.html`. The web build is a single page (`expo export` without static
 * rendering), so Expo Router's `+html.tsx` is never read; Expo takes `public/index.html` as its template for the dev
 * server and the export, fills in the title and adds the scripts. The page starts in Bulgarian, the default language. It
 * declares both colour schemes so scrollbars and form controls are drawn for the right one before the app starts, paints
 * the theme's background so a dark browser shows no white flash, and carries the print styles.
 * The file is written from here: `pnpm --filter @taxfiller/client exec vitest run test/webPage.test.ts -u`.
 */
export function pageHtml(): string {
  return `<!doctype html>
<html lang="bg">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1, shrink-to-fit=no" />
    <meta name="color-scheme" content="light dark" />
    <title>%WEB_TITLE%</title>
    <style id="expo-reset">
html, body { height: 100%; }
body { overflow: hidden; }
#root { display: flex; height: 100%; flex: 1; }
    </style>
    <style id="page">
html { background-color: ${palette.light.background}; color-scheme: light dark; }
@media (prefers-color-scheme: dark) { html { background-color: ${palette.dark.background}; } }
${printCss().trim()}
    </style>
  </head>
  <body>
    <noscript>Приложението има нужда от JavaScript. This app needs JavaScript.</noscript>
    <div id="root"></div>
  </body>
</html>
`;
}
