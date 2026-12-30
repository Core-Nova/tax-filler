/* eslint-disable max-lines-per-function, max-depth, no-restricted-syntax -- the page-side scan is serialised by page.evaluate and cannot call module functions; one journey test walks all screens in order */
import fs from 'node:fs';
import path from 'node:path';
import type { Page, TestInfo } from '@playwright/test';
import { test } from '@playwright/test';
import { PINNED_FLAGS, expect, pinFlags } from './fixtures';
import { axeViolations } from './a11y';
import { findProblems, goInApp, languageSwitch, visibleTexts } from './i18n';
import type { Lang } from './i18n';
import { answerNothingAbroad, heading, pick, proceed, startInterview, tick } from './helpers';
import {
  EMPLOYEE_INCOME,
  caseOfYear,
  checkEmployeeReviewScreen,
  expectEmployeePdf,
  fillDetails,
  household,
  preparedPdfText,
  reviewAndPrepare,
  signUpAndSignIn,
  typeEmployerCertificate,
} from './journey';

// J19 (milestone 2 check): the employee-with-two-children journey, collecting findings per screen instead of failing on the
// first one: console errors, failed requests, sideways scroll, clipped text, unlabeled controls, small touch targets,
// focus order and visibility, axe (WCAG 2.2 AA), words of the wrong language. Output: J19_OUT (default test-results/j19: one json per layout and a screenshot per screen).
const OUT = process.env.J19_OUT ?? path.resolve('test-results', 'j19');
fs.mkdirSync(OUT, { recursive: true });

interface Finding {
  layout: string;
  lang: string;
  screen: string;
  kind: string;
  detail: string;
}
const findings: Finding[] = [];
const screens: string[] = [];

async function inPageChecks(page: Page): Promise<{ kind: string; detail: string }[]> {
  return page.evaluate(() => {
    const out: { kind: string; detail: string }[] = [];
    const vw = document.documentElement.clientWidth;
    if (document.documentElement.scrollWidth - vw > 1)
      out.push({
        kind: 'side-scroll',
        detail: `scrollWidth ${document.documentElement.scrollWidth} > ${vw}`,
      });
    const label = (el: Element) =>
      (el.getAttribute('data-testid') ?? el.tagName.toLowerCase()) +
      ':' +
      (el.textContent ?? '')
        .trim()
        .slice(0, 30)
        .replace(/\d{6,}/g, '#');
    const seen = new Set<string>();
    for (const el of Array.from(document.querySelectorAll<HTMLElement>('body *'))) {
      if (!el.checkVisibility?.()) continue;
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      const cs = getComputedStyle(el);
      if (r.right > vw + 1 || r.left < -1) {
        const k = 'offscreen ' + label(el);
        if (!seen.has(k) && el.children.length === 0 && (el.textContent ?? '').trim()) {
          seen.add(k);
          out.push({
            kind: 'text-offscreen',
            detail: `${label(el)} x=${Math.round(r.left)}..${Math.round(r.right)} vw=${vw}`,
          });
        }
      }
      const clips =
        ['hidden', 'clip'].includes(cs.overflowX) || ['hidden', 'clip'].includes(cs.overflowY);
      if (clips && el.children.length === 0 && (el.textContent ?? '').trim()) {
        if (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1) {
          const k = 'clip ' + label(el);
          if (!seen.has(k)) {
            seen.add(k);
            out.push({
              kind: 'text-clipped',
              detail: `${label(el)} ${el.scrollWidth}x${el.scrollHeight} in ${el.clientWidth}x${el.clientHeight}`,
            });
          }
        }
      }
      if (cs.textOverflow === 'ellipsis' && el.scrollWidth > el.clientWidth + 1)
        out.push({ kind: 'text-ellipsis', detail: label(el) });
    }
    // controls without an accessible name
    const named = (el: Element) =>
      !!(
        el.getAttribute('aria-label') ||
        el.getAttribute('aria-labelledby') ||
        (el.textContent ?? '').trim() ||
        (el as HTMLInputElement).labels?.length ||
        el.getAttribute('title') ||
        el.querySelector('img[alt]')
      );
    for (const el of Array.from(
      document.querySelectorAll(
        'button,a[href],input,select,textarea,[role=button],[role=checkbox],[role=radio],[role=link]',
      ),
    )) {
      if (!(el as HTMLElement).checkVisibility?.()) continue;
      if ((el as HTMLInputElement).type === 'hidden') continue;
      if (!named(el)) out.push({ kind: 'no-name', detail: label(el) });
      const r = el.getBoundingClientRect();
      if (
        r.width > 0 &&
        (r.height < 24 || r.width < 24) &&
        !(el.tagName === 'A' && el.closest('p,li'))
      )
        out.push({
          kind: 'small-target',
          detail: `${label(el)} ${Math.round(r.width)}x${Math.round(r.height)}`,
        });
    }
    return out;
  });
}

async function focusWalk(page: Page, limit = 40): Promise<{ kind: string; detail: string }[]> {
  const out: { kind: string; detail: string }[] = [];
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  const trail: string[] = [];
  for (let i = 0; i < limit; i += 1) {
    await page.keyboard.press('Tab');
    const f = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement | null;
      if (!el || el === document.body) return null;
      const cs = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      const name = el.getAttribute('aria-label') ?? (el.textContent ?? '').trim().slice(0, 30);
      const ring =
        (cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0) || cs.boxShadow !== 'none';
      return {
        id: el.getAttribute('data-testid') ?? el.tagName.toLowerCase(),
        name: name.replace(/\d{6,}/g, '#'),
        ring,
        inView: r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth,
        top: Math.round(r.top),
        left: Math.round(r.left),
      };
    });
    if (!f) break;
    trail.push(`${f.id}(${f.name})`);
    if (!f.ring) out.push({ kind: 'focus-no-ring', detail: `${f.id} "${f.name}"` });
    if (!f.inView) out.push({ kind: 'focus-offscreen', detail: `${f.id} "${f.name}"` });
    if (trail.length > 3 && trail[0] === trail[trail.length - 1]) break;
  }
  out.push({ kind: 'focus-order', detail: trail.join(' > ') });
  return out;
}

async function audit(
  page: Page,
  info: TestInfo,
  lang: Lang,
  screen: string,
  opts: { focus?: boolean } = {},
): Promise<void> {
  const layout = info.project.name;
  await page.waitForLoadState('networkidle').catch(() => undefined);
  const add = (kind: string, detail: string) =>
    findings.push({ layout, lang, screen, kind, detail });
  screens.push(`${layout}/${lang}/${screen}`);
  for (const f of await inPageChecks(page)) add(f.kind, f.detail);
  for (const v of await axeViolations(page)) add('axe', v);
  const vt = await visibleTexts(page);
  for (const p of findProblems(screen, lang, vt)) add('i18n-' + p.kind, p.text);
  if (opts.focus) for (const f of await focusWalk(page)) add(f.kind, f.detail);
  const n = String(screens.length).padStart(3, '0');
  await page.screenshot({
    path: path.join(OUT, `${layout}-${lang}-${n}-${screen.replace(/\W+/g, '_')}.png`),
    fullPage: false,
  });
}

test('milestone 2: employee with two children, phone and desktop, Bulgarian and English', async ({
  page,
}, info) => {
  test.setTimeout(900_000);
  const layout = info.project.name;
  const errors: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'error' || m.type() === 'warning') {
      const t = m
        .text()
        .replace(/\d{6,}/g, '#')
        .slice(0, 300);
      errors.push(`${m.type()}: ${t} @${page.url().replace(/\?.*/, '')}`);
    }
  });
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message.slice(0, 300)}`));
  page.on('requestfailed', (r) =>
    errors.push(
      `requestfailed: ${r.method()} ${r.url().replace(/\?.*/, '')} ${r.failure()?.errorText}`,
    ),
  );
  page.on('response', (r) => {
    if (r.status() >= 400)
      errors.push(`http ${r.status()}: ${r.request().method()} ${r.url().replace(/\?.*/, '')}`);
  });

  const h = household(layout === 'mobile' ? 11 : 12);

  // welcome and sign-up screens
  page.on('request', (r) => {
    if (r.url().includes('/zzz')) errors.push(r.url());
  });
  await pinFlags(page, PINNED_FLAGS);
  await page.goto('/');
  await page.waitForLoadState('networkidle');
  await audit(page, info, 'bg', 'welcome', { focus: true });
  await page.getByRole('link', { name: 'Създай профил' }).click();
  await audit(page, info, 'bg', 'sign-up', { focus: true });

  await signUpAndSignIn(page);
  await expect(languageSwitch(page)).toBeVisible();
  await audit(page, info, 'bg', 'home', { focus: true });

  await startInterview(page);
  await expect(heading(page)).toContainText('2026');
  await audit(page, info, 'bg', 'q-S1', { focus: true });
  await tick(page, 'На трудов договор');
  await proceed(page);
  const steps: [string, () => Promise<void>][] = [
    ['S2', () => pick(page, 'Да')],
    ['S7', () => answerNothingAbroad(page)],
    ['E1', () => pick(page, '1')],
    ['E4', () => pick(page, 'Да')],
    ['E5', () => pick(page, 'Не')],
    ['S4', () => pick(page, 'Не')],
    ['S3', () => pick(page, 'Да')],
    ['L1', () => pick(page, 'Не, аз ще го ползвам')],
    ['L2', () => pick(page, 'Не')],
  ];
  for (const [key, act] of steps) {
    await expect(heading(page)).toBeVisible();
    await audit(page, info, 'bg', `q-${key}`, { focus: key === 'S2' || key === 'L1' });
    await act();
  }
  const done = page.getByRole('heading', { name: 'Готово с този раздел' });
  for (let i = 3; i < 40 && !(await done.isVisible()); i += 1) {
    await audit(page, info, 'bg', `q-rest-${i}`);
    await pick(page, 'Не');
  }
  await expect(done).toBeVisible();
  await audit(page, info, 'bg', 'section-done', { focus: true });

  const { id, currency } = await caseOfYear(page, 2026);
  expect(currency).toBe('EUR');

  // documents: the sheet for typing the certificate
  await page.goto('/documents');
  await expect(
    page.getByRole('button', { name: /^Служебна бележка от работодател/ }).first(),
  ).toBeVisible();
  await audit(page, info, 'bg', 'documents', { focus: true });
  await page
    .getByRole('button', { name: /^Служебна бележка от работодател/ })
    .first()
    .click();
  await audit(page, info, 'bg', 'documents-sheet');
  await page.getByRole('button', { name: 'Нямам го' }).click();
  await audit(page, info, 'bg', 'documents-manual-form', { focus: true });
  await page.keyboard.press('Escape');
  await typeEmployerCertificate(page, h, { year: 2026, ...EMPLOYEE_INCOME }, 'reload');
  await audit(page, info, 'bg', 'documents-after-save');

  await page.goto('/details');
  await expect(page.getByTestId('details-title')).toBeVisible();
  await audit(page, info, 'bg', 'details-empty', { focus: true });
  await fillDetails(page, h, 'reload', true);
  await page.goto('/details');
  await expect(page.getByTestId('details-title')).toBeVisible();
  await audit(page, info, 'bg', 'details-filled-two-children');

  await checkEmployeeReviewScreen(page, id, 'EUR', 'reload');
  await audit(page, info, 'bg', 'review', { focus: true });
  await reviewAndPrepare(page, 'reload');
  await audit(page, info, 'bg', 'prepared');
  expectEmployeePdf(await preparedPdfText(page), 'EUR');

  // the same screens in English (language kept by in-app navigation)
  await goInApp(page, '/');
  await languageSwitch(page).click();
  await expect(languageSwitch(page)).toHaveText('Български');
  await audit(page, info, 'en', 'home', { focus: true });
  await goInApp(page, '/interview/S1');
  await audit(page, info, 'en', 'q-S1', { focus: true });
  for (const route of ['/documents', '/details', '/review', '/finish', '/account']) {
    await goInApp(page, route);
    await audit(page, info, 'en', route.slice(1), { focus: route === '/review' });
  }
  // open the English manual-entry sheet
  await goInApp(page, '/documents');
  try {
    await page
      .getByRole('button', { name: /employer|работодател/i })
      .first()
      .click({ timeout: 8000 });
    await audit(page, info, 'en', 'documents-sheet');
    await page.getByRole('button', { name: /don.t have/i }).click({ timeout: 8000 });
    await audit(page, info, 'en', 'documents-manual-form', { focus: true });
  } catch (e) {
    findings.push({
      layout,
      lang: 'en',
      screen: 'documents-sheet',
      kind: 'journey-step-failed',
      detail: String(e).slice(0, 200),
    });
    await page.screenshot({ path: path.join(OUT, `${layout}-en-documents-fail.png`) });
  }

  // English questionnaire for a second case-less walk: first questions with the first choice
  fs.writeFileSync(
    path.join(OUT, `${layout}.json`),
    JSON.stringify({ findings, errors, screens }, null, 1),
  );
});
