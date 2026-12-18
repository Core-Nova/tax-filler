import type { RecordType, WorkflowKind, WorkflowRule } from '@taxfiller/api-types';
import { AUTOMATION_EVENTS, HANDOFFS, type Handoff } from './handoffs';
import { FIRM } from './stageFirm';
import { INBOX } from './stageInbox';
import { MONEY } from './stageMoney';
import { MONTHLY } from './stageMonthly';
import { SETUP } from './stageSetup';
import { WIN } from './stageWin';
import type { KindGuide, KindGuides } from './types';

/**
 * The Workflows page's own text (AF52), in Bulgarian and English: the stages, what each record kind and status means,
 * the handoffs, the daily journeys, the buttons and the design decisions. The statuses and the rules themselves come
 * from the server (`GET /api/firm/v1/workflows`); this module only explains them, and the record sheet's How it
 * works tab reads the same text.
 */
export type { Copy, KindGuide } from './types';
export { textOf } from './types';
export { AUTOMATION_COMMANDS, AUTOMATION_EVENTS, HANDOFFS } from './handoffs';
export type { Handoff } from './handoffs';
export { JOURNEYS } from './journeys';
export { BUTTONS } from './buttons';
export { DECISIONS } from './decisions';

export type StageKey = 'win' | 'setup' | 'monthly' | 'inbox' | 'money' | 'firm';

/** The six stages in order, each with its record kinds. */
export const STAGES: { key: StageKey; kinds: KindGuides }[] = [
  { key: 'win', kinds: WIN },
  { key: 'setup', kinds: SETUP },
  { key: 'monthly', kinds: MONTHLY },
  { key: 'inbox', kinds: INBOX },
  { key: 'money', kinds: MONEY },
  { key: 'firm', kinds: FIRM },
];

const GUIDES: KindGuides = Object.assign({}, ...STAGES.map((s) => s.kinds));

/** The explanation of a record kind, or undefined for a kind the page does not know yet. */
export function guideOf(type: string): KindGuide | undefined {
  return (GUIDES as Record<string, KindGuide | undefined>)[type];
}

/** The stage a kind belongs to. */
export function stageOf(type: string): StageKey | undefined {
  return STAGES.find((s) => type in s.kinds)?.key;
}

/** The kinds the server served for a stage, in the stage's order; unknown kinds are left to `unplacedKinds`. */
export function kindsOfStage(stage: StageKey, kinds: WorkflowKind[]): WorkflowKind[] {
  const order = Object.keys(STAGES.find((s) => s.key === stage)?.kinds ?? {});
  return order
    .map((type) => kinds.find((k) => k.type === type))
    .filter((k): k is WorkflowKind => k !== undefined);
}

/** Served statuses (as `type.status`) that have no explanation here; the coverage test wants none. */
export function missingExplanations(kinds: WorkflowKind[]): string[] {
  return kinds.flatMap((k) =>
    k.statuses
      .filter((s) => guideOf(k.type)?.statuses[s.key] === undefined)
      .map((s) => `${k.type}.${s.key}`),
  );
}

/** The handoffs that start or end at a kind. */
export function handoffsOf(type: RecordType): Handoff[] {
  return HANDOFFS.filter((h) => h.from === type || h.to.includes(type));
}

/** The firm's rules that run a handoff: an "on" rule on the handoff's trigger event. */
export function rulesFor(handoff: Handoff, rules: WorkflowRule[]): WorkflowRule[] {
  return handoff.event ? rules.filter((r) => r.event === handoff.event) : [];
}

/** The rules whose trigger event touches a kind. */
export function rulesOfKind(type: RecordType, rules: WorkflowRule[]): WorkflowRule[] {
  return rules.filter((r) => AUTOMATION_EVENTS[r.event]?.kinds.includes(type));
}
