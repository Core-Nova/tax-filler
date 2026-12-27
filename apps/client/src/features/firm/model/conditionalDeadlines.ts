import type { ConditionalDeadline, DeadlineGeneration } from '@taxfiller/api-types';
import type { Language } from '../../../i18n/messages';
import { localText } from '../../../interview/logic';
import { formatMoney } from '../../finish';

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

/** The amount of a condition as the app writes amounts; without a currency of the pack, the bare number. */
const moneyText = (amount: string, currency: string | null, lang: Language): string =>
  currency ? formatMoney(amount, currency, lang) : amount;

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
  const value =
    condition.type === 'money'
      ? moneyText(condition.value, currency, lang)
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

/** The entries said not to apply: what the service keeps, corrected by what was decided since the run. */
export function notApplicableIds(
  generation: DeadlineGeneration,
  decided: ReadonlyMap<string, boolean>,
): Set<string> {
  const ids = generation.conditional.filter((e) => decided.get(entryId(e)) ?? e.notApplicable);
  return new Set(ids.map(entryId));
}

/** The entries still to decide by client, without those that do not apply and the periods already added. */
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
