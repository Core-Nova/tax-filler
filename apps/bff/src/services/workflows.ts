import type {
  WorkflowKind,
  WorkflowRule,
  WorkflowStatus,
  WorkflowTransition,
  WorkflowsView,
} from '@taxfiller/api-types';
import { LISTED_STATUSES, RECORD_KIND_TYPES } from '../models/recordKinds.js';
import {
  RECORD_OWNERS,
  type FirmService,
  type Language,
  type RecordType,
} from '../models/records.js';
import { statusLabel } from './records.js';

/** One kind as a service's `GET /v1/record-kinds` serves it (contracts `RecordKindLifecycle`). */
export interface ServedLifecycle {
  type: string;
  initialStatus: string;
  statuses: { key: string; terminal: boolean }[];
  transitions: { key: string; from: string[]; to: string; automatic?: string }[];
}

/** What a service answered: its kinds by wire type, or `null` when it did not answer (or not in the contract's shape). */
export type ServedKinds = Map<string, ServedLifecycle> | null;

const isText = (v: unknown): v is string => typeof v === 'string';
const isTexts = (v: unknown): v is string[] => Array.isArray(v) && v.every(isText);

function statusOf(item: unknown): ServedLifecycle['statuses'][number] | null {
  const s = item as { key?: unknown; terminal?: unknown } | null;
  return s && isText(s.key) ? { key: s.key, terminal: s.terminal === true } : null;
}

function transitionOf(item: unknown): ServedLifecycle['transitions'][number] | null {
  const t = item as { key?: unknown; from?: unknown; to?: unknown; automatic?: unknown } | null;
  if (!t || !isText(t.key) || !isTexts(t.from) || !isText(t.to)) return null;
  return {
    key: t.key,
    from: t.from,
    to: t.to,
    ...(isText(t.automatic) ? { automatic: t.automatic } : {}),
  };
}

function lifecycleOf(item: unknown): ServedLifecycle | null {
  const k = item as {
    type?: unknown;
    initialStatus?: unknown;
    statuses?: unknown;
    transitions?: unknown;
  } | null;
  if (!k || !isText(k.type) || !isText(k.initialStatus)) return null;
  if (!Array.isArray(k.statuses) || !Array.isArray(k.transitions)) return null;
  const statuses = k.statuses.map(statusOf).filter((s) => s !== null);
  const transitions = k.transitions.map(transitionOf).filter((t) => t !== null);
  return { type: k.type, initialStatus: k.initialStatus, statuses, transitions };
}

/** A service's answer to `GET /v1/record-kinds` as kinds by wire type; anything but a 200 of that shape is `null`. */
export function servedKinds(status: number, body: unknown): ServedKinds {
  const kinds = (body as { kinds?: unknown } | null)?.kinds;
  if (status !== 200 || !Array.isArray(kinds)) return null;
  const served = kinds.map(lifecycleOf).filter((k) => k !== null);
  return new Map(served.map((k) => [k.type, k]));
}

function labelled(
  type: RecordType,
  key: string,
  language: Language,
  terminal?: boolean,
): WorkflowStatus {
  const label = statusLabel(type, key, language);
  return { key, ...(label ? { label } : {}), ...(terminal === undefined ? {} : { terminal }) };
}

function servedKind(type: RecordType, served: ServedLifecycle, language: Language): WorkflowKind {
  const transitions: WorkflowTransition[] = served.transitions;
  return {
    type,
    service: RECORD_OWNERS[type],
    origin: 'service',
    statuses: served.statuses.map((s) => labelled(type, s.key, language, s.terminal)),
    transitions,
  };
}

/**
 * One record kind of the page: from its service when that service serves lifecycles (`origin: service`, or
 * `unavailable` with no statuses when it did not answer or does not name the kind), else from [LISTED_STATUSES]
 * (`origin: bff`) until its service serves them.
 */
function kindOf(
  type: RecordType,
  answers: ReadonlyMap<FirmService, ServedKinds>,
  language: Language,
): WorkflowKind {
  const service = RECORD_OWNERS[type];
  if (!answers.has(service)) {
    const statuses = (LISTED_STATUSES[type] ?? []).map((key) => labelled(type, key, language));
    return { type, service, origin: 'bff', statuses };
  }
  const served = answers.get(service)?.get(RECORD_KIND_TYPES[type]);
  if (!served) return { type, service, origin: 'unavailable', statuses: [] };
  return servedKind(type, served, language);
}

/**
 * The Workflows page (AF52): every record kind with its statuses in lifecycle order (the initial one first), labelled
 * from the copy catalogue, with the moves its service enforces. [answers] holds what each service of
 * `LIFECYCLE_SERVICES` answered; a service that did not answer leaves only its kinds unavailable.
 */
export function workflowKinds(
  language: Language,
  answers: ReadonlyMap<FirmService, ServedKinds> = new Map(),
): WorkflowKind[] {
  return (Object.keys(RECORD_OWNERS) as RecordType[]).map((type) =>
    kindOf(type, answers, language),
  );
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
