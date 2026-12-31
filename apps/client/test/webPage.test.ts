import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { pageHtml } from '../src/web/page';
import { printCss } from '../src/web/print';

const ROOT = join(__dirname, '..');

describe('the web page around the app', () => {
  it('public/index.html, the template Expo reads, is what the tokens and print styles say', async () => {
    await expect(pageHtml()).toMatchFileSnapshot(join(ROOT, 'public/index.html'));
  });

  it('starts in Bulgarian, holds the print styles and leaves the title to Expo', () => {
    const page = pageHtml();
    expect(page).toContain('<html lang="bg">');
    expect(page).toContain(printCss().trim());
    expect(page).toContain('%WEB_TITLE%');
    expect(page).toContain('<div id="root"></div>');
  });

  it('there is no +html.tsx: a single-page build never reads it', () => {
    expect(existsSync(join(ROOT, 'src/app/+html.tsx'))).toBe(false);
  });
});
