import type { FirmMe, FirmSearchResult } from '@taxfiller/api-types';
import { can, canSeeSettings, recordLinks } from './more';
import { type PageOn, pageOn } from './pageFlags';
import { type CreateFlow, canCreate } from './quickCreate';
import { hitPath, hitState } from './search';
import { goLetterOf } from './shortcuts';
import { hrefOf, navGroups } from './workspaceNav';

export type PaletteGroup = 'records' | 'pages' | 'commands';

export const PALETTE_GROUPS: PaletteGroup[] = ['records', 'pages', 'commands'];

/**
 * What picking an entry does: go to an address, open a record (the side sheet in the frame, else its screen) or open
 * a create dialog over the page.
 */
export type PaletteAction =
  | { kind: 'go'; href: string }
  | { kind: 'record'; type: string; id: string }
  | { kind: 'create'; flow: CreateFlow }
  | { kind: 'none' };

export interface PaletteEntry {
  /** Stable across renders; recents remember it. */
  id: string;
  group: PaletteGroup;
  /** Already in the member's language. */
  label: string;
  /** A second line (a record's type and state), already in the member's language. */
  detail?: string;
  action: PaletteAction;
  /** `hit-<id>` for a record, `palette-<group>-<key>` for the others. */
  testId: string;
  /** The keys that do the same on the web (`G T`); shown there only, never on a phone. */
  hint?: string;
}

/** The name of an option for native screen readers: the label, then the second line. The web names it by its text. */
export function optionName(entry: PaletteEntry, detail: string[]): string {
  return [entry.label, detail.join(' · ')].filter(Boolean).join(', ');
}

type Label = (key: string) => string;

/** Screens of More that the sidebar does not list. `records`: the records pack's own rule (`recordLinks`). */
const MORE_PAGES: [key: string, label: string, rule: 'records' | string | null][] = [
  ['aml', 'firm.aml.title', 'records'],
  ['intake', 'firm.intake.title', 'records'],
  ['nra', 'firm.nra.title', 'records'],
  ['template-library', 'firm.tplib.title', 'records'],
  ['service-catalogue', 'firm.cat.title', 'records'],
  ['notifications', 'firm.notif.title', 'records'],
  ['access-log', 'firm.log.title', 'records'],
  ['registers', 'firm.reg.title', 'client.read'],
  ['availability', 'firm.avail.title', 'meeting.write'],
  ['hand-back', 'firm.handBack.title', null],
];

const page = (key: string, label: string): PaletteEntry => {
  const letter = goLetterOf(key);
  return {
    id: `page:${key || 'today'}`,
    group: 'pages',
    label,
    action: { kind: 'go', href: hrefOf(key) },
    testId: `palette-page-${key || 'today'}`,
    ...(letter ? { hint: `G ${letter}` } : {}),
  };
};

/** Every firm page the member may open: the sidebar's items and the screens of More, by the same permission rules. */
export function pageEntries(me: FirmMe, label: Label, on: PageOn = pageOn): PaletteEntry[] {
  const listed = navGroups(me, on).flatMap((g) => g.items);
  const known = new Set(listed.map((i) => i.key));
  const records = new Set(recordLinks(me, on));
  const extra = MORE_PAGES.filter(([key, , rule]) => {
    if (known.has(key)) return false;
    if (rule === 'records') return records.has(key);
    return rule === null || can(me, rule);
  });
  return [
    ...listed.map((i) => page(i.key, label(i.label))),
    ...extra.map(([key, text]) => page(key, label(text))),
  ];
}

interface CommandSpec {
  id: string;
  /** The page (route key) that holds the flow; the member needs to be allowed to open it. */
  page: string;
  /** A permission on top of the page's own, by name; `firm.manage` is the partner check. */
  permission?: string;
  /** The page it goes to when that is not `page` itself (route key under `/firm`); left out while its flag is off. */
  target?: string;
  /** A create flow: the command opens its dialog over the page instead of going to `page`. */
  flow?: CreateFlow;
}

/**
 * Commands that run a flow the client already has. "New …" opens the create dialog where the member is (demo
 * palette); the others go to the screen where the flow is.
 */
const COMMANDS: CommandSpec[] = [
  { id: 'newTask', page: '', flow: 'task' },
  { id: 'newClient', page: 'leads', flow: 'client' },
  { id: 'newJob', page: 'pipelines', flow: 'job' },
  { id: 'newProposal', page: 'engagements', flow: 'proposal' },
  { id: 'startWork', page: 'recurring', permission: 'job.write', target: 'start-work' },
  {
    id: 'addServices',
    page: 'engagements',
    permission: 'firm.manage',
    target: 'service-catalogue',
  },
  { id: 'logTime', page: 'time' },
  { id: 'email', page: 'inbox' },
  { id: 'meeting', page: 'calendar', permission: 'meeting.write' },
  { id: 'upload', page: 'documents' },
  { id: 'invoice', page: 'billing' },
  { id: 'invite', page: 'team', permission: 'firm.manage' },
  { id: 'settings', page: 'settings', permission: 'firm.manage' },
];

function commandAllowed(me: FirmMe, spec: CommandSpec, pages: Set<string>): boolean {
  if (!pages.has(spec.page)) return false;
  if (spec.flow) return canCreate(me, spec.flow);
  if (spec.permission === 'firm.manage') return canSeeSettings(me);
  return spec.permission === undefined || can(me, spec.permission);
}

const actionOf = (spec: CommandSpec): PaletteAction =>
  spec.flow
    ? { kind: 'create', flow: spec.flow }
    : { kind: 'go', href: hrefOf(spec.target ?? spec.page) };

/** The commands this member may run, in menu order. */
export function commandEntries(me: FirmMe, label: Label, on: PageOn = pageOn): PaletteEntry[] {
  const pages = new Set(navGroups(me, on).flatMap((g) => g.items.map((i) => i.key)));
  const listed = COMMANDS.filter((spec) => on(spec.target ?? spec.page));
  return listed
    .filter((spec) => commandAllowed(me, spec, pages))
    .map((spec) => ({
      id: `command:${spec.id}`,
      group: 'commands' as const,
      label: label(`firm.palette.cmd.${spec.id}`),
      action: actionOf(spec),
      testId: `palette-command-${spec.id}`,
    }));
}

type Hit = FirmSearchResult['items'][number];

/** What a hit shows beyond the server's own text: a thread's client name and state, in the member's language. */
export interface HitCopy {
  /** The client's name for a thread hit; absent when it cannot be resolved (the label then stands alone). */
  clientName?: string;
  /** A thread's state as words (`Open`, `Archived`); absent for an unknown state. */
  threadState?: string;
}

/** A thread's first line: the fixed label, then the client's name when known (the server never sends a subject). */
function threadLabel(typeLabel: string, copy: HitCopy): string {
  return copy.clientName ? `${typeLabel} · ${copy.clientName}` : typeLabel;
}

/** A search hit as an entry: a client or a thread opens a page, other records the sheet or their screen, the rest nothing. */
export function recordEntry(hit: Hit, typeLabel: string, copy: HitCopy = {}): PaletteEntry {
  const path = hitPath(hit);
  const goes = hit.type === 'clients' || hit.type === 'threads';
  const action: PaletteAction =
    path === null
      ? { kind: 'none' }
      : goes
        ? { kind: 'go', href: path }
        : { kind: 'record', type: hit.type, id: hit.id };
  const thread = hit.type === 'threads';
  const state = thread ? copy.threadState : hitState(hit);
  const detail = [typeLabel, state].filter(Boolean).join(' · ');
  return {
    id: `record:${hit.type}:${hit.id}`,
    group: 'records',
    label: thread ? threadLabel(typeLabel, copy) : hit.title,
    detail,
    action,
    testId: `hit-${hit.id}`,
  };
}

const fold = (text: string) => text.trim().toLocaleLowerCase();

/** Pages and commands that contain the typed text (a word of it anywhere); everything when nothing is typed. */
export function filterEntries(entries: PaletteEntry[], query: string): PaletteEntry[] {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return entries;
  return entries.filter((e) => words.every((w) => fold(e.label).includes(w)));
}

function rankOf(recents: string[], entry: PaletteEntry): number {
  const i = recents.indexOf(entry.id);
  return i < 0 ? Number.MAX_SAFE_INTEGER : i;
}

/** The entries picked most recently first (newest first among them); the others keep their order. */
export function recentFirst(entries: PaletteEntry[], recents: string[]): PaletteEntry[] {
  return entries
    .map((entry, order) => ({ entry, order }))
    .sort((a, b) => rankOf(recents, a.entry) - rankOf(recents, b.entry) || a.order - b.order)
    .map((x) => x.entry);
}

export const MAX_RECENTS = 5;

/** The recents list after picking `id`: newest first, no duplicate, at most five. */
export function remember(recents: string[], id: string): string[] {
  return [id, ...recents.filter((r) => r !== id)].slice(0, MAX_RECENTS);
}

/** The groups in order with their entries; empty groups dropped. The flat order is the keyboard order. */
export function grouped(
  entries: PaletteEntry[],
): { group: PaletteGroup; entries: PaletteEntry[] }[] {
  return PALETTE_GROUPS.map((group) => ({
    group,
    entries: entries.filter((e) => e.group === group),
  })).filter((g) => g.entries.length > 0);
}

/** The next active index for an arrow key: wraps at both ends; -1 when there is nothing to pick. */
export function moveActive(current: number, delta: 1 | -1, length: number): number {
  if (length === 0) return -1;
  if (current < 0) return delta === 1 ? 0 : length - 1;
  return (current + delta + length) % length;
}
