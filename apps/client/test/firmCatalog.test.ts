import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { approvalLinkTables } from '../src/i18n/approvalLinkTables';
import { csvTables } from '../src/i18n/csvTables';
import { firmPortalTables } from '../src/i18n/firmPortalTables';
import { firmTables } from '../src/i18n/firmTables';
import { planTables } from '../src/i18n/planTables';
import { portalTables } from '../src/i18n/portalTables';
import { publicPageTables } from '../src/i18n/publicPageTables';
import { recordTables } from '../src/i18n/recordTables';
import { settingsTables } from '../src/i18n/settingsTables';
import { posix, reachable, sourceFiles } from './support/importGraph';

// vitest runs from apps/client
const ROOT = process.cwd();
const SRC = resolve(ROOT, 'src');
const FIRM_KEYS = Object.keys(firmTables.bg);

/** Route files outside the firm workspace: what a taxpayer, a portal client or a signed-out visitor can open. */
function otherRoutes(): string[] {
  return sourceFiles(resolve(SRC, 'app')).filter((f) => !posix(SRC, f).startsWith('app/firm/'));
}

/**
 * The [keys] a file names, literally or as the start of a template such as `plans.status.` + a value. `error.` is left
 * out: a problem code without a line of its own falls back to a general one (errorText).
 */
function keysIn(file: string, keys: readonly string[]): string[] {
  const code = readFileSync(file, 'utf8');
  const starts = [...code.matchAll(/`([\w.]+\.)\$\{/g)].flatMap((m) =>
    m[1] && m[1] !== 'error.' ? [m[1]] : [],
  );
  return keys.filter(
    (key) =>
      code.includes(`'${key}'`) ||
      code.includes(`"${key}"`) ||
      starts.some((start) => key.startsWith(start)),
  );
}

describe('the firm workspace text loads with the firm area (MB07)', () => {
  it('is not in the catalogue until firmCatalog.ts loads, then is there in both languages', async () => {
    vi.resetModules();
    const fresh = await import('../src/i18n/messages');
    const bg = fresh.messages.bg as Record<string, string>;
    const en = fresh.messages.en as Record<string, string>;
    expect(bg['common.continue']).toBe('Продължи');
    expect(FIRM_KEYS.filter((key) => bg[key] !== undefined)).toEqual([]);

    await import('../src/i18n/firmCatalog');
    expect(FIRM_KEYS.filter((key) => bg[key] === undefined)).toEqual([]);
    expect(Object.keys(firmTables.en).filter((key) => en[key] === undefined)).toEqual([]);
    expect(bg['firm.doc.title']).toBe(firmTables.bg['firm.doc.title']);
  });

  it('has no key of the core catalogue (a split must not change any text)', async () => {
    vi.resetModules();
    const fresh = await import('../src/i18n/messages');
    const core = Object.keys(fresh.messages.bg);
    expect(FIRM_KEYS.filter((key) => core.includes(key))).toEqual([]);
  });

  it('is loaded by the firm shell, which every firm route renders in', () => {
    const layout = readFileSync(resolve(SRC, 'app/firm/_layout.tsx'), 'utf8');
    expect(layout).toMatch(/FirmShell/);
    const shell = readFileSync(resolve(SRC, 'features/firm/components/FirmShell.tsx'), 'utf8');
    expect(shell).toMatch(/^import '\.\.\/\.\.\/\.\.\/i18n\/firmCatalog';$/m);
  });

  it('is not used by any module a route outside the firm area imports', () => {
    const outside = reachable(otherRoutes());
    const users = [...outside]
      .filter((file) => !posix(SRC, file).startsWith('i18n/'))
      .flatMap((file) => keysIn(file, FIRM_KEYS).map((key) => `${posix(SRC, file)}: ${key}`));
    expect(users).toEqual([]);
    const files = [...outside].map((f) => posix(SRC, f));
    expect(files).not.toContain('i18n/firmCatalog.ts');
    expect(files).not.toContain('i18n/firmTables.ts');
  });
});

/** The portal's own tables and those it shares with the firm workspace follow the same rules. */
const AREAS = [
  { catalog: 'portalCatalog', tables: portalTables, shells: ['portal'], folders: ['app/portal/'] },
  {
    catalog: 'firmPortalCatalog',
    tables: firmPortalTables,
    shells: ['firm', 'portal'],
    folders: ['app/firm/', 'app/portal/'],
  },
] as const;

const SHELLS = {
  firm: 'features/firm/components/FirmShell.tsx',
  portal: 'features/portal/components/PortalShell.tsx',
} as const;

/**
 * Modules a route outside an area reaches only through a feature's index file and never runs: the landing of a portal
 * invitation (app/join-portal.tsx) takes the firm's branding from features/portal, whose index also exports this one.
 */
const REACHED_NOT_RUN = ['features/portal/model/uploadLine.ts'];

describe.each(AREAS)('the text of $catalog loads with its area (MB07)', (area) => {
  const keys = Object.keys(area.tables.bg);

  it('is not in the catalogue until it loads, then is there in both languages', async () => {
    vi.resetModules();
    const fresh = await import('../src/i18n/messages');
    const bg = fresh.messages.bg as Record<string, string>;
    const en = fresh.messages.en as Record<string, string>;
    expect(keys.filter((key) => bg[key] !== undefined)).toEqual([]);

    await import(`../src/i18n/${area.catalog}.ts`);
    expect(keys.filter((key) => bg[key] === undefined)).toEqual([]);
    expect(Object.keys(area.tables.en).filter((key) => en[key] === undefined)).toEqual([]);
  });

  it('is loaded by the shell of each of its areas', () => {
    for (const name of area.shells) {
      const layout = readFileSync(resolve(SRC, `app/${name}/_layout.tsx`), 'utf8');
      expect(layout).toMatch(name === 'firm' ? /FirmShell/ : /PortalShell/);
      const shell = readFileSync(resolve(SRC, SHELLS[name]), 'utf8');
      expect(shell).toContain(`import '../../../i18n/${area.catalog}';`);
    }
  });

  it('is not used by any module a route outside its areas imports', () => {
    const routes = sourceFiles(resolve(SRC, 'app')).filter(
      (f) => !area.folders.some((folder) => posix(SRC, f).startsWith(folder)),
    );
    const users = [...reachable(routes)]
      .filter((file) => !posix(SRC, file).startsWith('i18n/'))
      .filter((file) => !REACHED_NOT_RUN.includes(posix(SRC, file)))
      .flatMap((file) => keysIn(file, keys).map((key) => `${posix(SRC, file)}: ${key}`));
    expect(users).toEqual([]);
  });
});

describe('the text about CSV files loads with the screens that read them (MB07)', () => {
  it('is not in the catalogue until a module that shows it loads', async () => {
    vi.resetModules();
    const fresh = await import('../src/i18n/messages');
    const bg = fresh.messages.bg as Record<string, string>;
    const keys = Object.keys(csvTables.bg);
    expect(keys.filter((key) => bg[key] !== undefined)).toEqual([]);

    await import('../src/i18n/csvIssues');
    expect(keys.filter((key) => bg[key] === undefined)).toEqual([]);
  });

  it('is not named by any module of the start page or of a route without a CSV file', () => {
    const routes = sourceFiles(resolve(SRC, 'app')).filter(
      (f) => !/^app\/(documents|firm)\//.test(posix(SRC, f)),
    );
    const users = [...reachable(routes)]
      .filter((file) => !posix(SRC, file).startsWith('i18n/'))
      .flatMap((file) =>
        keysIn(file, Object.keys(csvTables.bg)).map((key) => `${posix(SRC, file)}: ${key}`),
      );
    expect(users).toEqual([]);
  });
});

/** Text of one feature, loaded by the screens that show it, wherever they are. */
const FEATURES = [
  { catalog: 'approvalLinkCatalog', tables: approvalLinkTables },
  { catalog: 'planCatalog', tables: planTables },
  { catalog: 'publicPageCatalog', tables: publicPageTables },
  { catalog: 'recordCatalog', tables: recordTables },
  { catalog: 'settingsCatalog', tables: settingsTables },
] as const;

/** The modules a first visit to the start page loads: what the root layout and the index route import (MB07). */
const firstLoad = () =>
  [...reachable([resolve(SRC, 'app/_layout.tsx'), resolve(SRC, 'app/index.tsx')])].map((f) =>
    posix(SRC, f),
  );

describe.each(FEATURES)(
  'the text of $catalog loads with the screens that show it (MB07)',
  (feature) => {
    const keys = Object.keys(feature.tables.bg);

    it('is not in the catalogue until it loads, then is there in both languages', async () => {
      vi.resetModules();
      const fresh = await import('../src/i18n/messages');
      const bg = fresh.messages.bg as Record<string, string>;
      const en = fresh.messages.en as Record<string, string>;
      expect(keys.filter((key) => bg[key] !== undefined)).toEqual([]);

      await import(`../src/i18n/${feature.catalog}.ts`);
      expect(keys.filter((key) => bg[key] === undefined)).toEqual([]);
      expect(Object.keys(feature.tables.en).filter((key) => en[key] === undefined)).toEqual([]);
    });

    it('is loaded by every route that shows one of its keys, and by some route', () => {
      const catalog = `i18n/${feature.catalog}.ts`;
      const routes = sourceFiles(resolve(SRC, 'app'));
      const showsText = new Set(
        [...reachable(routes)].filter(
          (file) => !posix(SRC, file).startsWith('i18n/') && keysIn(file, keys).length > 0,
        ),
      );
      const showing = routes.flatMap((route) => {
        const modules = [...reachable([route])];
        if (!modules.some((file) => showsText.has(file))) return [];
        return [
          { route: posix(SRC, route), loads: modules.some((f) => posix(SRC, f) === catalog) },
        ];
      });
      expect(showing.length).toBeGreaterThan(0);
      expect(showing.filter((r) => !r.loads)).toEqual([]);
    });
  },
);

it('no key is in two of the tables that load later (the order they load in must not change a text)', () => {
  const all = [
    firmTables,
    portalTables,
    firmPortalTables,
    csvTables,
    approvalLinkTables,
    publicPageTables,
    planTables,
    recordTables,
    settingsTables,
  ];
  const seen = all.flatMap((tables) => Object.keys(tables.bg));
  expect(seen.filter((key, i) => seen.indexOf(key) !== i)).toEqual([]);
});

/** The text tables of messages.ts. Several serve screens that open later and could still move (README, "Performance"). */
const FIRST_TEXT = [
  'accountMessages',
  'accountantProfileMessages',
  'accountantTermsMessages',
  'accountantWorkspaceMessages',
  'advanceTaxMessages',
  'approvalLinkErrorMessages',
  'brandingMessages',
  'buttonMessages',
  'captureMessages',
  'caseDeletionMessages',
  'consentMessages',
  'cookieConsentMessages',
  'correctionMessages',
  'delegationMessages',
  'documentRequestMessages',
  'documentTypeMessages',
  'errorMessages',
  'finishMessages',
  'firmCalendarMessages',
  'firmInviteMessages',
  'firmMessages',
  'frameMessages',
  'handoffPanelMessages',
  'healthConsentMessages',
  'helpMessages',
  'historyMessages',
  'homeMessages',
  'legalMessages',
  'lockMessages',
  'obligationMessages',
  'shortcutMessages',
  'taxpayerFrameMessages',
  'themeMessages',
  'updateMessages',
  'uploadQueueMessages',
  'workspaceMessages',
];

/** The folders of src/features the start page and the root layout take code from. */
const FIRST_FEATURES = [
  'account',
  'accountantWorkspace',
  'advanceTax',
  'analytics',
  'appLock',
  'auth',
  'caseDeletion',
  'chat',
  'connection',
  'cookieConsent',
  'delegation',
  'documents',
  'errorReporting',
  'finish',
  'firm',
  'flags',
  'home',
  'legal',
  'links',
  'notifications',
  'obligations',
  'portal',
  'push',
  'questionnaire',
  'taxpayerFrame',
  'update',
  'workspace',
];

const sorted = (names: readonly string[]) => [...names].sort((a, b) => a.localeCompare(b));

/**
 * What a first visit downloads is pinned by name, so a screen or a text that reaches it is a decision and not an
 * accident (startup-budget.json limits its size). Before adding a name: can the route that shows it load it instead
 * (a *Catalog.ts module, a route of its own)? A name that is gone is simply taken out.
 */
describe('the first load holds only what is listed here (MB07)', () => {
  it('text tables', () => {
    const tables = firstLoad().filter((f) => /^i18n\/.*(Messages|Tables|Catalog)\.ts$/.test(f));
    expect(sorted(tables.map((f) => f.slice('i18n/'.length, -'.ts'.length)))).toEqual(
      sorted(FIRST_TEXT),
    );
  });

  it('features', () => {
    const features = firstLoad().flatMap((f) => /^features\/([^/]+)\//.exec(f)?.[1] ?? []);
    expect(sorted([...new Set(features)])).toEqual(sorted(FIRST_FEATURES));
  });
});
