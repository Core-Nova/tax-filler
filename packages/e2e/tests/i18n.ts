import { fileURLToPath } from 'node:url';
import type { Locator, Page } from '@playwright/test';
import { loadCatalogue } from '../../../scripts/lib/i18n-catalogue.mjs';

/**
 * Q06: what is wrong with the words on a screen. Reads the visible text and the visible text-bearing
 * attributes (aria-label, placeholder, title, alt) and reports raw message keys, unfilled `{placeholders}`,
 * programming leftovers, Latin words on a Bulgarian screen and Cyrillic on an English one.
 */
export type Lang = 'bg' | 'en';

/** Latin words that belong on a Bulgarian screen: format names, units, brand and product names, form codes. */
export const LATIN_ALLOWED = new Set(
  [
    'EUR',
    'IBAN',
    'PDF',
    'CSV',
    'JPG',
    'PNG',
    'MB',
    'NRA',
    'IBAN',
    'JSON',
    'Google',
    'Chrome',
    'Windows',
    'Firefox',
    'Safari',
    'Edge',
    'Android',
    'iPhone',
    'iOS',
    'macOS',
    'Linux',
    'Mara',
    'English',
    'Enter',
    'Esc',
    'Tab',
    'OK',
    'PIN',
    'SMS',
    'QR',
    'URL',
    'SHA',
    'ID',
  ].map((w) => w.toLowerCase()),
);

/** Cyrillic that belongs on an English screen: the language switch and the official term shown beside the English one. */
export const CYRILLIC_ALLOWED = ['Български', 'област', 'община'];

/**
 * Every key of the client, also of the texts that load with their area or screen (*Catalog.ts). Read from the folder by
 * the reader of the translation export, so a new catalogue is known here without an edit.
 */
const MESSAGES_DIR = fileURLToPath(new URL('../../../apps/client/src/i18n/', import.meta.url));
const KEYS = new Set(loadCatalogue(MESSAGES_DIR).entries.keys());
const KEY_SHAPE = /(?<![\w./@-])[a-z][a-zA-Z0-9]*(?:\.[a-zA-Z0-9_]+)+(?![\w@-])/g;
const UUID = /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi;
const LEFTOVERS = /\b(undefined|NaN|\[object Object\])\b|\{\w+\}/;

/** The word with a few characters either side, so a failure says where on the screen it is. */
const around = (text: string, index: number, word: string): string =>
  text.slice(Math.max(0, index - 30), index + word.length + 30).replace(/\s+/g, ' ');

export interface Problem {
  screen: string;
  kind: 'raw-key' | 'placeholder' | 'leftover' | 'english-on-bulgarian' | 'bulgarian-on-english';
  text: string;
}

/** The text a person can see or hear right now on the page, or only in the part that `within` (a CSS selector) names. */
export async function visibleTexts(page: Page, within = 'body'): Promise<string[]> {
  return page.evaluate((selector) => {
    const root = document.querySelector<HTMLElement>(selector);
    if (!root) throw new Error(`nothing on the page is ${selector}`);
    const out: string[] = [root.innerText];
    root.querySelectorAll('[aria-label],[placeholder],[title],img[alt]').forEach((el) => {
      const visible = (el as HTMLElement).checkVisibility?.() ?? true;
      if (!visible) return;
      for (const attribute of ['aria-label', 'placeholder', 'title', 'alt']) {
        const value = el.getAttribute(attribute);
        if (value) out.push(value);
      }
    });
    return out;
  }, within);
}

/** Words of one text that do not belong on a screen of the given language, as `[kind, text]`. */
function wordsOutOfPlace(lang: Lang, text: string): [Problem['kind'], string][] {
  if (lang === 'bg') {
    return [...text.matchAll(/[A-Za-z][A-Za-z'’-]{2,}/g)]
      .filter((m) => !LATIN_ALLOWED.has(m[0].toLowerCase()))
      .map((m) => ['english-on-bulgarian', around(text, m.index, m[0])]);
  }
  const cleaned = CYRILLIC_ALLOWED.reduce((t, w) => t.split(w).join(' '), text);
  return [...cleaned.matchAll(/\p{Script=Cyrillic}[\p{Script=Cyrillic}'’-]*/gu)].map((m) => [
    'bulgarian-on-english',
    m[0],
  ]);
}

/** Problems in one text, as `[kind, text]`. */
function problemsOf(lang: Lang, raw: string): [Problem['kind'], string][] {
  const text = raw.replace(UUID, ' ');
  const found: [Problem['kind'], string][] = [];
  for (const m of text.matchAll(KEY_SHAPE)) if (KEYS.has(m[0])) found.push(['raw-key', m[0]]);
  const left = LEFTOVERS.exec(text);
  if (left) found.push([left[0].startsWith('{') ? 'placeholder' : 'leftover', left[0]]);
  return [...found, ...wordsOutOfPlace(lang, text)];
}

/** Problems in the given texts of one screen, each once. */
export function findProblems(screen: string, lang: Lang, texts: string[]): Problem[] {
  const seen = new Set<string>();
  const problems: Problem[] = [];
  for (const [kind, text] of texts.flatMap((t) => problemsOf(lang, t))) {
    if (seen.has(`${kind} ${text}`)) continue;
    seen.add(`${kind} ${text}`);
    problems.push({ screen, kind, text });
  }
  return problems;
}

/** The language switch: among the links of Home on a phone, in the bar of the taxpayer frame on a wide screen. */
export const languageSwitch = (page: Page): Locator =>
  page.getByTestId(/^(taxpayer-)?lang-switch$/).filter({ visible: true });

/**
 * Client-side navigation that keeps the language (a full page load starts in Bulgarian again). Fails when the
 * app answered with a full page load instead, because every later screen would then be in the wrong language.
 */
export async function goInApp(page: Page, route: string): Promise<void> {
  await page.evaluate((r) => {
    (window as unknown as { __kept?: boolean }).__kept = true;
    history.pushState({}, '', r);
    dispatchEvent(new PopStateEvent('popstate'));
  }, route);
  await page.waitForURL((url) => url.pathname + url.search === route);
  await page.waitForLoadState('networkidle');
  const kept = await page.evaluate(
    () => (window as unknown as { __kept?: boolean }).__kept === true,
  );
  if (!kept) throw new Error(`${route} made a full page load, the language was lost`);
}

export const format = (problems: Problem[]): string =>
  problems.map((p) => `${p.screen}: ${p.kind}: "${p.text}"`).join('\n');
