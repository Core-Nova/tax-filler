import { ScrollViewStyleReset } from 'expo-router/html';
import type { PropsWithChildren } from 'react';
import { palette } from '../theme/tokens';
import { printCss } from '../web/print';

/**
 * The web page around the app. It declares both colour schemes so scrollbars and form controls are drawn for the
 * right one before the app starts, and paints the page in the theme's background so a dark browser shows no white
 * flash. The app then sets the exact scheme (including the person's own choice) when it runs.
 */
export default function Root({ children }: PropsWithChildren) {
  const css = `
html { background-color: ${palette.light.background}; color-scheme: light dark; }
@media (prefers-color-scheme: dark) { html { background-color: ${palette.dark.background}; } }
${printCss()}`;
  return (
    <html lang="bg">
      <head>
        <meta charSet="utf-8" />
        <meta httpEquiv="X-UA-Compatible" content="IE=edge" />
        <meta name="viewport" content="width=device-width, initial-scale=1, shrink-to-fit=no" />
        <meta name="color-scheme" content="light dark" />
        <ScrollViewStyleReset />
        <style dangerouslySetInnerHTML={{ __html: css }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
