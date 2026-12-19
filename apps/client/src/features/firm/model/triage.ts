import type {
  FirmScreen,
  RecordAction,
  RecordEnvelope,
  TransitionRequest,
} from '@taxfiller/api-types';
import { tomorrowMorning } from '../../../i18n/dates';
import { countOf, envelopesOf, isPartial } from './screens';

export type TriageList = 'new' | 'assigned-to-me' | 'snoozed' | 'waiting' | 'overdue';
export const TRIAGE_LISTS: TriageList[] = ['new', 'assigned-to-me', 'snoozed'];
/** The lists the inbox tools add (AF37): items waiting on the client and items past their first-reply time. */
export const TOOL_LISTS: TriageList[] = ['waiting', 'overdue'];

export interface TriageView {
  list: TriageList;
  count: number;
  partial: boolean;
  items: RecordEnvelope[];
}

/** The inbox list of items nobody is assigned to; the Inbox badge of the sidebar counts this list and nothing else. */
export const UNASSIGNED_LIST: TriageList = 'new';

/** How many items the unassigned list holds (the same figure the list shows). */
export function unassignedCount(screen: FirmScreen): number {
  return countOf(screen, UNASSIGNED_LIST);
}

/** Each triage list with its count, rows and whether its part failed. */
export function triageLists(screen: FirmScreen, tools = false): TriageView[] {
  return (tools ? [...TRIAGE_LISTS, ...TOOL_LISTS] : TRIAGE_LISTS).map((list) => ({
    list,
    count: countOf(screen, list),
    partial: isPartial(screen, list),
    items: envelopesOf(screen, list),
  }));
}

/** The three quick actions of a triage row (swipe is a shortcut, never the only way). */
export type QuickKey = 'assign' | 'wait' | 'done' | 'snooze';
/** `wait` is offered by the service only while the inbox tools are on. */
export const QUICK_KEYS: QuickKey[] = ['assign', 'wait', 'snooze', 'done'];

/** What the quick actions fill in by themselves. */
export interface QuickContext {
  memberId: string;
  now: Date;
}

const AUTO_INPUT: Record<string, (ctx: QuickContext) => string> = {
  assigneeId: (ctx) => ctx.memberId,
  until: (ctx) => tomorrowMorning(ctx.now),
  /** The quick "Done" closes the item as handled without a reply claimed; the item's own page chooses a reason. */
  resolution: () => 'archived',
};

/** The quick actions this caller may run now: those the server offers and whose inputs are all known. */
export function quickActions(record: RecordEnvelope): RecordAction[] {
  if (record.lock) return [];
  return QUICK_KEYS.flatMap((key) => {
    const action = record.actions.find(
      (a) => a.key === key && (a.kind === 'transition' || a.kind === 'command'),
    );
    const known = action?.input?.every((name) => name in AUTO_INPUT) ?? true;
    return action && known ? [action] : [];
  });
}

/** The transition request of a quick action: the target status and the inputs filled in. */
export function quickRequest(action: RecordAction, ctx: QuickContext): TransitionRequest {
  const input: Record<string, string> = {};
  for (const name of action.input ?? []) input[name] = AUTO_INPUT[name]!(ctx);
  const to = action.to ?? action.key;
  return Object.keys(input).length > 0 ? { to, input } : { to };
}

/** The body of a command route (`POST /triage-items/{id}/{key}`): the inputs filled in, no target status. */
export function commandBody(action: RecordAction, ctx: QuickContext): Record<string, string> {
  const input: Record<string, string> = {};
  for (const name of action.input ?? []) input[name] = AUTO_INPUT[name]!(ctx);
  return input;
}
