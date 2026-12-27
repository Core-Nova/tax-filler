import type { ConditionalDeadline, DeadlineGeneration } from '@taxfiller/api-types';
import type { Language } from '../../../i18n/messages';
import { localText } from '../../../interview/logic';

export type Condition = ConditionalDeadline['conditions'][number];
export type Period = ConditionalDeadline['periods'][number];

/** One condition in words: a copy key with its values. */
export interface ConditionLine {
  key: string;
  values: Record<string, string>;
}

const COMPARISONS: Record<string, string> = {
  eq: 'is',
  ne: 'isNot',
  gt: 'over',
  gte: 'from',
  lt: 'under',
  lte: 'upTo',
};

const ENTITY_KINDS = new Set(['company', 'sole_trader', 'person', 'association']);

/** Whether a yes-or-no fact has to be true; null when the condition is not of that form. */
function wantedAnswer(condition: Condition): boolean | null {
  if (condition.value !== 'true' && condition.value !== 'false') return null;
  if (condition.op !== 'eq' && condition.op !== 'ne') return null;
  return (condition.value === 'true') === (condition.op === 'eq');
}

/** The value of an entity-kind condition as words, or '' for a kind this client does not know. */
const kindText = (value: string, copyOf: (key: string) => string): string =>
  ENTITY_KINDS.has(value) ? copyOf(`firm.cond.kind.${value}`) : '';

/**
 * A condition in plain words. A fact the calendar does not name, or a comparison this client does not know, is said as
 * such: a raw key is never shown, and nothing is made up about it.
 */
export function conditionLine(
  condition: Condition,
  currency: string | null,
  lang: Language,
  copyOf: (key: string) => string,
): ConditionLine {
  const fact = localText(condition.title, lang);
  const unknown = { key: 'firm.cond.unknown', values: {} };
  if (fact === '') return unknown;
  if (condition.type === 'boolean') {
    const wanted = wantedAnswer(condition);
    return wanted === null
      ? unknown
      : { key: wanted ? 'firm.cond.yes' : 'firm.cond.no', values: { fact } };
  }
  const comparison = COMPARISONS[condition.op];
  if (comparison === undefined) return unknown;
  const money = condition.type === 'money';
  const value = money
    ? `${condition.value} ${currency ?? ''}`.trim()
    : kindText(condition.value, copyOf);
  return value === '' ? unknown : { key: `firm.cond.${comparison}`, values: { fact, value } };
}

/** The id of one deadline that could be added, stable across two runs. */
export const optionId = (entry: ConditionalDeadline, period: Period): string =>
  [entry.entityId, entry.ruleKey, period.period ?? 'once'].join('|');

export const entryId = (entry: ConditionalDeadline): string => `${entry.entityId}|${entry.ruleKey}`;

export interface ClientDeadlines {
  clientId: string;
  entries: ConditionalDeadline[];
}

/** The entries still to decide by client, without the hidden ones and the periods already added. */
export function byClient(
  generation: DeadlineGeneration,
  hidden: ReadonlySet<string>,
  added: ReadonlySet<string>,
): ClientDeadlines[] {
  const groups = new Map<string, ConditionalDeadline[]>();
  for (const entry of generation.conditional) {
    if (hidden.has(entryId(entry))) continue;
    const periods = entry.periods.filter((p) => !added.has(optionId(entry, p)));
    if (periods.length === 0) continue;
    const known = groups.get(entry.clientId) ?? [];
    groups.set(entry.clientId, [...known, { ...entry, periods }]);
  }
  return [...groups].map(([clientId, entries]) => ({ clientId, entries }));
}

/** The ordinary deadline record a person's yes makes: the date is the rule pack's, never computed here. */
export function deadlineBody(
  entry: ConditionalDeadline,
  period: Period,
  year: number,
  title: string,
): Record<string, unknown> {
  return {
    entityId: entry.entityId,
    clientId: entry.clientId,
    ruleKey: entry.ruleKey,
    year,
    ...(period.period ? { period: period.period } : {}),
    title: [title, period.period].filter(Boolean).join(' · ').slice(0, 200),
    due: period.due,
  };
}
