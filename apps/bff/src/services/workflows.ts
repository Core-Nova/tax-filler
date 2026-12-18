import type { WorkflowKind, WorkflowRule, WorkflowsView } from '@taxfiller/api-types';
import { RECORD_STATUSES } from '../models/recordStatuses.js';
import { RECORD_OWNERS, type Language, type RecordType } from '../models/records.js';
import { statusLabel } from './records.js';

/**
 * The Workflows page (AF52): every record kind with its statuses in lifecycle order, labelled from the copy catalogue,
 * and the firm's automation rules as work-service answered them. The page's explanations live in the client; the
 * statuses and rules come from here so the client never keeps its own list.
 */
export function workflowKinds(language: Language): WorkflowKind[] {
  return (Object.keys(RECORD_OWNERS) as RecordType[]).map((type) => ({
    type,
    service: RECORD_OWNERS[type],
    statuses: RECORD_STATUSES[type].map((key) => {
      const label = statusLabel(type, key, language);
      return label ? { key, label } : { key };
    }),
  }));
}

type Envelope = {
  id?: unknown;
  status?: { key?: unknown };
  data?: {
    name?: unknown;
    trigger?: { event?: unknown; afterDays?: unknown };
    action?: { command?: unknown };
  };
};

/** One automation envelope as a rule: ids and codes only; an envelope missing its trigger or command is left out. */
function ruleOf(item: Envelope): WorkflowRule | null {
  const data = item.data ?? {};
  const event = data.trigger?.event;
  const command = data.action?.command;
  if (typeof item.id !== 'string' || typeof event !== 'string' || typeof command !== 'string')
    return null;
  const afterDays = data.trigger?.afterDays;
  return {
    id: item.id,
    name: typeof data.name === 'string' ? data.name : '',
    on: item.status?.key === 'on',
    event,
    command,
    ...(typeof afterDays === 'number' ? { afterDays } : {}),
  };
}

/** The rules of a work-service page of automations. */
export function workflowRules(body: unknown): WorkflowRule[] {
  const items = (body as { items?: unknown } | null)?.items;
  if (!Array.isArray(items)) return [];
  return items.map((item) => ruleOf(item as Envelope)).filter((r): r is WorkflowRule => r !== null);
}

/** What the member sees of the rules for work-service's answer status (`null`: no answer). */
export function automationsFor(status: number | null, body: unknown): WorkflowsView['automations'] {
  if (status === 200) return { access: 'shown', rules: workflowRules(body) };
  if (status === 403) return { access: 'forbidden', rules: [] };
  return { access: 'unavailable', rules: [] };
}
