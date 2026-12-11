import type {
  FirmScreen,
  RecordAction,
  RecordEnvelope,
  TransitionRequest,
} from '@taxfiller/api-types';
import { tomorrowMorning } from './dates';
import { countOf, envelopesOf, isPartial } from './screens';

export type TriageList = 'new' | 'assigned-to-me' | 'snoozed';
export const TRIAGE_LISTS: TriageList[] = ['new', 'assigned-to-me', 'snoozed'];

export interface TriageView {
  list: TriageList;
  count: number;
  partial: boolean;
  items: RecordEnvelope[];
}

/** Each triage list with its count, rows and whether its part failed. */
export function triageLists(screen: FirmScreen): TriageView[] {
  return TRIAGE_LISTS.map((list) => ({
    list,
    count: countOf(screen, list),
    partial: isPartial(screen, list),
    items: envelopesOf(screen, list),
  }));
}

/** The three quick actions of a triage row (swipe is a shortcut, never the only way). */
export type QuickKey = 'assign' | 'done' | 'snooze';
export const QUICK_KEYS: QuickKey[] = ['assign', 'snooze', 'done'];

/** What the quick actions fill in by themselves. */
export interface QuickContext {
  memberId: string;
  now: Date;
}

const AUTO_INPUT: Record<string, (ctx: QuickContext) => string> = {
  assigneeId: (ctx) => ctx.memberId,
  until: (ctx) => tomorrowMorning(ctx.now),
};

/** The quick actions this caller may run now: those the server offers and whose inputs are all known. */
export function quickActions(record: RecordEnvelope): RecordAction[] {
  if (record.lock) return [];
  return QUICK_KEYS.flatMap((key) => {
    const action = record.actions.find((a) => a.key === key && a.kind === 'transition');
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
