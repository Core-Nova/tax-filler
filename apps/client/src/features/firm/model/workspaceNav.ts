import type { FirmMe } from '@taxfiller/api-types';
import { seesPayroll } from '../payroll/model/access';
import { seesBooks } from '../books/model/access';
import { seesAccounting } from '../vat/model/access';
import { can, recordLinks } from './more';
import { type PageOn, pageOn } from './pageFlags';

/** What a sidebar badge counts. Each badge has a name here and the same count as the list its item opens. */
export type BadgeKind = 'unassigned';

export interface NavItem {
  /** The route segment under `/firm` (`''` for Today). */
  key: string;
  /** Copy key of the label. */
  label: string;
  badge?: BadgeKind;
}

export interface NavGroup {
  key: 'work' | 'clients' | 'money' | 'firm';
  items: NavItem[];
}

/** Items whose permission is checked by a name (the record screens use `recordLinks`). */
const PERMISSION: Record<string, string> = {
  pipelines: 'job.read',
  engagements: 'client.read',
  onboarding: 'client.read',
  reports: 'report.read',
  proposals: 'client.read',
  planner: 'report.read',
  settings: 'firm.manage',
};

const GROUPS: NavGroup[] = [
  {
    key: 'work',
    items: [
      { key: '', label: 'firm.tab.today' },
      { key: 'inbox', label: 'firm.tab.inbox', badge: 'unassigned' },
      { key: 'pipelines', label: 'firm.pipeline.title' },
      { key: 'calendar', label: 'firm.tab.calendar' },
      { key: 'vat', label: 'firm.vat.title' },
      { key: 'payroll', label: 'firm.payroll.title' },
      { key: 'books', label: 'firm.books.title' },
    ],
  },
  {
    key: 'clients',
    items: [
      { key: 'clients', label: 'firm.tab.clients' },
      { key: 'leads', label: 'firm.leads.title' },
      { key: 'onboarding', label: 'firm.onb.title' },
      { key: 'documents', label: 'firm.doc.title' },
      { key: 'registrations', label: 'firm.regs.title' },
      { key: 'engagements', label: 'firm.eng.title' },
    ],
  },
  {
    key: 'money',
    items: [
      { key: 'proposals', label: 'firm.prop.title' },
      { key: 'billing', label: 'firm.bill.title' },
      { key: 'time', label: 'firm.time.title' },
      { key: 'recurring', label: 'firm.rec.title' },
      { key: 'penalties', label: 'firm.pen.title' },
      { key: 'planner', label: 'firm.plannerPage.title' },
    ],
  },
  {
    key: 'firm',
    items: [
      { key: 'templates', label: 'firm.tpl.title' },
      { key: 'reports', label: 'firm.reports.title' },
      { key: 'team', label: 'firm.team.title' },
      { key: 'workflows', label: 'firm.wf.title' },
      { key: 'settings', label: 'firm.area.settings.title' },
      { key: 'more', label: 'firm.tab.more' },
    ],
  },
];

const RECORD_KEYS = new Set([
  'documents',
  'leads',
  'billing',
  'time',
  'recurring',
  'penalties',
  'templates',
  'registrations',
]);

/** A screen of the records pack needs its permission (`recordLinks`); the others are open or named in PERMISSION. */
function allowed(me: FirmMe, key: string, on: PageOn): boolean {
  if (key === 'vat') return seesAccounting(me, on);
  if (key === 'payroll') return seesPayroll(me, on);
  if (key === 'books') return seesBooks(me, on);
  if (key in PERMISSION) return can(me, PERMISSION[key]!);
  return !RECORD_KEYS.has(key) || recordLinks(me, on).includes(key);
}

/** The sidebar groups for a member: only the items they may open, and no group left empty. */
export function navGroups(me: FirmMe, on: PageOn = pageOn): NavGroup[] {
  return GROUPS.map((g) => ({ ...g, items: g.items.filter((i) => allowed(me, i.key, on)) })).filter(
    (g) => g.items.length > 0,
  );
}

export const hrefOf = (key: string) => (key === '' ? '/firm' : `/firm/${key}`);

/** Whether the item is the page shown: Today only at `/firm`, the others for their address and what is below it. */
export function isCurrent(pathname: string, key: string): boolean {
  const path = pathname.replace(/\/+$/, '') || '/';
  if (key === '') return path === '/firm';
  return path === hrefOf(key) || path.startsWith(`${hrefOf(key)}/`);
}

/** The sidebar shows from the desktop width on the web only; the phone and tablet keep the bottom tabs and More. */
export function showsSidebar(width: number, os: string, desktop: number): boolean {
  return os === 'web' && width >= desktop;
}
