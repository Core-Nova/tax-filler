import type { LocalText } from '../models/finish.js';
import { localTextOf } from './localText.js';

type Row = Record<string, unknown>;

const isRow = (value: unknown): value is Row => typeof value === 'object' && value !== null;
const rowsOf = (value: unknown): Row[] => (Array.isArray(value) ? value.filter(isRow) : []);

/** What a condition of the calendar asks about an entity, as the rule pack names it. */
interface FactTitle {
  type: string | null;
  title: LocalText | null;
  perPeriod: boolean;
}

/** The names a year's rule pack gives to its deadline rules and to the facts their conditions ask. */
export interface CalendarTitles {
  currency: string | null;
  rules: ReadonlyMap<string, LocalText | null>;
  facts: ReadonlyMap<string, FactTitle>;
}

/** The titles of tax-engine's `GET /v1/{country}/{year}/deadlines`: rules of a period and rules of an event alike. */
export function calendarTitlesOf(body: unknown): CalendarTitles {
  const pack = isRow(body) ? body : {};
  const rules = new Map<string, LocalText | null>();
  for (const rule of [...rowsOf(pack.deadlines), ...rowsOf(pack.events)]) {
    if (typeof rule.ruleKey === 'string' && !rules.has(rule.ruleKey)) {
      rules.set(rule.ruleKey, localTextOf(rule.title));
    }
  }
  const facts = new Map<string, FactTitle>();
  for (const fact of rowsOf(pack.facts)) {
    if (typeof fact.key !== 'string') continue;
    facts.set(fact.key, {
      type: typeof fact.type === 'string' ? fact.type : null,
      title: localTextOf(fact.title),
      perPeriod: fact.perPeriod === true,
    });
  }
  return { currency: typeof pack.currency === 'string' ? pack.currency : null, rules, facts };
}

/** work-service's generation result with the names of its rules and facts; without titles it says so (`partial`). */
export function namedGeneration(body: unknown, titles: CalendarTitles | null): Row {
  const result = isRow(body) ? body : {};
  return {
    ...result,
    currency: titles?.currency ?? null,
    conditional: rowsOf(result.conditional).map((entry) => namedConditional(entry, titles)),
    ...(titles ? {} : { partial: ['titles'] }),
  };
}

function namedConditional(entry: Row, titles: CalendarTitles | null): Row {
  return {
    ...entry,
    title: titles?.rules.get(String(entry.ruleKey)) ?? null,
    conditions: rowsOf(entry.conditions).map((condition) => {
      const fact = titles?.facts.get(String(condition.fact));
      return {
        ...condition,
        type: fact?.type ?? null,
        title: fact?.title ?? null,
        perPeriod: fact?.perPeriod ?? false,
      };
    }),
  };
}

/** A catalogue service with the names of its deadline rules, in the order the service lists them. */
export function namedService(body: unknown, titles: CalendarTitles | null): Row {
  const detail = isRow(body) ? body : {};
  const keys = Array.isArray(detail.deadlines) ? detail.deadlines.map(String) : [];
  return {
    ...detail,
    deadlineTitles: keys.map((ruleKey) => ({ ruleKey, title: titles?.rules.get(ruleKey) ?? null })),
    ...(titles || keys.length === 0 ? {} : { partial: ['deadlineTitles'] }),
  };
}
