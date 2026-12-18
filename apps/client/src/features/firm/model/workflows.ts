import type { WorkflowKind, WorkflowRule, WorkflowsView } from '@taxfiller/api-types';
import { HANDOFFS, type Handoff, rulesFor } from './workflowGuide';

/** The tabs of the Workflows page (AF52), each with its own address `?tab=<key>`. */
export const WORKFLOW_TABS = [
  'map',
  'journeys',
  'lifecycles',
  'automations',
  'buttons',
  'decisions',
] as const;

export type WorkflowTab = (typeof WORKFLOW_TABS)[number];

/** The tab of an address parameter; anything else is the map. */
export function parseWorkflowTab(value: string | undefined): WorkflowTab {
  return (WORKFLOW_TABS as readonly string[]).includes(value ?? '')
    ? (value as WorkflowTab)
    : 'map';
}

/** The served kind of a type, or undefined. */
export function kindOf(view: WorkflowsView, type: string | undefined): WorkflowKind | undefined {
  return type ? view.kinds.find((k) => k.type === type) : undefined;
}

/** How a handoff runs for this firm: by an on or off rule, or by people when no rule of the firm runs it. */
export type HandoffRun = 'ruleOn' | 'ruleOff' | 'people';

export function handoffRun(handoff: Handoff, rules: WorkflowRule[]): HandoffRun {
  const mine = rulesFor(handoff, rules);
  if (mine.length === 0) return 'people';
  return mine.some((r) => r.on) ? 'ruleOn' : 'ruleOff';
}

/** How many handoffs can run as automations (they name a trigger event). */
export function automatable(): number {
  return HANDOFFS.filter((h) => h.event !== undefined).length;
}
