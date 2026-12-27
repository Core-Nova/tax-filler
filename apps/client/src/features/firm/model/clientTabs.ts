import type { FirmMe, FirmScreen } from '@taxfiller/api-types';
import { seesPayroll } from '../payroll/model/access';
import { seesAccounting } from '../vat/model/access';
import { can } from './more';
import { type OverviewSection, overviewSections } from './overview';

/**
 * The tabs of a client page, each with an address of its own (`/firm/clients/<id>/<tab>`), as in the chosen design
 * (docs/demo/firm-workspace-v2.html, the client page): the rail and the company switch stay beside or above every tab.
 */
export const CLIENT_TABS = [
  'overview',
  'work',
  'documents',
  'messages',
  'accounting',
  'compliance',
  'billing',
] as const;

export type ClientTab = (typeof CLIENT_TABS)[number];

/** The lists of the client screen (BFF `clientOverview`) each tab shows; the other parts are cards of the tab. */
export const TAB_SECTIONS: Readonly<Record<ClientTab, readonly string[]>> = {
  overview: ['group', 'entities', 'people', 'facts'],
  work: ['jobs', 'requests'],
  documents: [],
  messages: [],
  accounting: [],
  compliance: [],
  billing: ['invoices'],
};

/** The tabs offered to a member: Accounting only where the firm uses it and the member may read it. */
export const tabsFor = (me: FirmMe): ClientTab[] =>
  CLIENT_TABS.filter((tab) => tab !== 'accounting' || seesAccounting(me) || seesPayroll(me));

/** The tab an address names, or null when it is none of the client tabs. */
export function parseClientTab(value: unknown): ClientTab | null {
  const list: readonly string[] = CLIENT_TABS;
  return typeof value === 'string' && list.includes(value) ? (value as ClientTab) : null;
}

/** The company an address names (`?company=<id>`), or empty for all of them. */
export function parseCompany(value: unknown): string {
  return typeof value === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(value) ? value : '';
}

/** The address of the client page itself: the overview on a wide screen, the list of pages on a phone. */
export const clientHref = (id: string) => `/firm/clients/${encodeURIComponent(id)}`;

/** The address of one tab of a client, with the chosen company kept so the switch survives a tab change. */
export function clientTabHref(id: string, tab: ClientTab, company?: string): string {
  const base = `${clientHref(id)}/${tab}`;
  return company ? `${base}?company=${encodeURIComponent(company)}` : base;
}

/** The lists of one tab, in the order of the overview, filtered to the chosen company where that applies. */
export function tabSections(
  screen: FirmScreen,
  tab: ClientTab,
  entityId?: string,
): OverviewSection[] {
  const keys = TAB_SECTIONS[tab];
  return overviewSections(screen, entityId).filter((s) => keys.includes(s.key));
}

/** The number shown on the Work tab: the jobs listed for the chosen company (none when the list failed). */
export function workCount(screen: FirmScreen, entityId?: string): number {
  const jobs = overviewSections(screen, entityId).find((s) => s.key === 'jobs');
  return jobs && !jobs.partial ? jobs.items.length : 0;
}

/** A link from a tab to the firm-wide screen that holds more of the same (all the files, the inbox, AML files). */
interface TabLink {
  key: string;
  /** Copy key of the label. */
  label: string;
  href: string;
}

const LINKS: Readonly<Record<ClientTab, readonly [string, string | null, boolean][]>> = {
  // [screen, permission (null: the screen decides), whether the screen opens on this client]
  overview: [],
  work: [['pipelines', 'job.read', false]],
  documents: [['documents', 'client.read', true]],
  messages: [['inbox', 'mail.read', true]],
  accounting: [],
  compliance: [
    ['aml', 'aml.read', false],
    ['nra', 'job.read', false],
  ],
  billing: [
    ['billing', 'invoice.read', false],
    ['engagements', null, false],
  ],
};

/** The links of a tab this member may follow; the documents and the inbox open on the client (and company). */
export function tabLinks(me: FirmMe, clientId: string, tab: ClientTab, company = ''): TabLink[] {
  return LINKS[tab]
    .filter(([, permission]) => permission === null || can(me, permission))
    .map(([screen, , scoped]) => {
      const query = new URLSearchParams(
        scoped ? { client: clientId, ...(company ? { entity: company } : {}) } : {},
      ).toString();
      const path = `/firm/${screen}`;
      return {
        key: screen,
        label: `firm.client.link.${screen}`,
        href: query ? `${path}?${query}` : path,
      };
    });
}
