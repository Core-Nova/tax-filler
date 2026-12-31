import type { Language } from '../models/records.js';
import type { Section } from '../models/firm.js';
import type { ScreenPart } from './fanOut.js';
import { statusLabel } from './records.js';

type Row = Record<string, unknown>;

const isObject = (value: unknown): value is Row => typeof value === 'object' && value !== null;
const text = (value: unknown): string | undefined =>
  typeof value === 'string' && value !== '' ? value : undefined;
const itemsOf = (body: unknown): Row[] =>
  isObject(body) && Array.isArray(body.items) ? body.items.filter(isObject) : [];
const dataOf = (envelope: Row): Row => (isObject(envelope.data) ? envelope.data : {});
const statusKey = (envelope: Row): string | undefined =>
  isObject(envelope.status) ? text(envelope.status.key) : undefined;

/** How many open jobs the rail lists. */
export const RAIL_NEXT = 4;
const LIST_LIMIT = 50;
const OPEN_INVOICE = new Set(['issued', 'partial', 'overdue']);
const DONE_JOB = new Set(['filed', 'invoiced']);

/** A decimal string (`120.5`) in whole cents, or undefined when it is not one. */
export function toCents(amount: unknown): bigint | undefined {
  if (typeof amount !== 'string' || !/^-?\d+(\.\d{1,2})?$/.test(amount)) return undefined;
  const negative = amount.startsWith('-');
  const [whole = '0', fraction = ''] = amount.replace('-', '').split('.');
  const cents = BigInt(whole) * 100n + BigInt(fraction.padEnd(2, '0') || '0');
  return negative ? -cents : cents;
}

/** Whole cents as a decimal string with two places. */
export function fromCents(cents: bigint): string {
  const negative = cents < 0n;
  const abs = negative ? -cents : cents;
  const fraction = (abs % 100n).toString().padStart(2, '0');
  return `${negative ? '-' : ''}${abs / 100n}.${fraction}`;
}

interface Money {
  amount: unknown;
  currency: unknown;
}

const moneyOf = (value: unknown): Money | undefined =>
  isObject(value) ? { amount: value.amount, currency: value.currency } : undefined;

/**
 * Adds amounts of one currency (the first one met; others are left out, never converted). `undefined` when there is
 * nothing to add.
 */
export function sumMoney(
  values: (Money | undefined)[],
): { amount: string; currency: string } | undefined {
  let currency: string | undefined;
  let total = 0n;
  for (const value of values) {
    const cents = toCents(value?.amount);
    const code = text(value?.currency);
    if (cents === undefined || !code) continue;
    currency ??= code;
    if (code === currency) total += cents;
  }
  return currency ? { amount: fromCents(total), currency } : undefined;
}

const section = (key: string, row: Row): Section[] => [{ key, items: [row] }];

/** The client group: its status, year since and risk note. */
export function clientSection(body: unknown): Section[] {
  if (!isObject(body)) return [];
  const data = dataOf(body);
  const since = typeof data.since === 'number' ? data.since : undefined;
  return section('client', {
    status: statusKey(body) ?? 'client',
    ...(since !== undefined ? { since } : {}),
    ...(text(data.riskNote) ? { riskNote: text(data.riskNote) } : {}),
  });
}

/** Lead, backup and the restricted flag of the one assignment. */
export function assignmentSection(body: unknown): Section[] {
  const first = itemsOf(body)[0];
  if (!first) return [];
  const data = dataOf(first);
  return section('assignment', {
    ...(text(data.leadId) ? { leadId: text(data.leadId) } : {}),
    backupId: text(data.backupId) ?? null,
    restricted: data.restricted === true,
  });
}

/** The AML file's status (with its label), rating and next review date. */
export function amlSection(language: Language) {
  return (body: unknown): Section[] => {
    const first = itemsOf(body)[0];
    if (!first) return [];
    const data = dataOf(first);
    const status = statusKey(first) ?? 'draft';
    const label = statusLabel('aml-files', status, language);
    return section('aml', {
      status,
      ...(label ? { statusLabel: label } : {}),
      ...(text(data.nextReview) ? { nextReview: text(data.nextReview) } : {}),
      ...(text(data.rating) ? { rating: text(data.rating) } : {}),
    });
  };
}

/** The fees of the active engagements, added. */
export function feeSection(body: unknown): Section[] {
  const active = itemsOf(body).filter((e) => statusKey(e) === 'active');
  const total = sumMoney(active.map((e) => moneyOf(dataOf(e).fee)));
  return total ? section('fee', { ...total }) : [];
}

const openOf = (invoice: Row): Money | undefined => {
  const data = dataOf(invoice);
  const total = toCents(moneyOf(data.total)?.amount);
  const paid = toCents(moneyOf(data.paid)?.amount) ?? 0n;
  // V50: credit notes to the invoice lower what is owed
  const credited = toCents(moneyOf(data.credited)?.amount) ?? 0n;
  const currency = moneyOf(data.total)?.currency;
  return total === undefined ? undefined : { amount: fromCents(total - credited - paid), currency };
};

/** What is still open on issued, part paid and overdue invoices; nothing owed is `0.00` in the first invoice's currency. */
export function owedSection(body: unknown): Section[] {
  // a credit note is `issued` too but is not owed: what it takes back is in the invoice's `credited`
  const unpaid = itemsOf(body).filter(
    (i) => OPEN_INVOICE.has(statusKey(i) ?? '') && dataOf(i).kind !== 'credit_note',
  );
  const total = sumMoney(unpaid.map(openOf));
  if (!total)
    return section('owed', { amount: '0.00', currency: 'EUR', invoices: 0, overdue: false });
  return section('owed', {
    ...total,
    invoices: unpaid.length,
    overdue: unpaid.some((i) => statusKey(i) === 'overdue'),
  });
}

/** The companies and people of the client group (id, name, kind); only when the group has more than one. */
export function companiesSection(body: unknown): Section[] {
  const items = itemsOf(body).map((entity) => ({
    id: text(entity.id) ?? '',
    name: text(dataOf(entity).name) ?? '',
    kind: text(dataOf(entity).entityKind) ?? 'company',
  }));
  return items.length > 1 ? [{ key: 'companies', items }] : [];
}

const dueOf = (job: Row): string => text(dataOf(job).due) ?? '9999-12-31';

/** The next open jobs by due date (jobs without one last). */
export function nextSection(language: Language) {
  return (body: unknown): Section[] => {
    const open = itemsOf(body).filter((job) => !DONE_JOB.has(statusKey(job) ?? ''));
    const sorted = [...open].sort((a, b) => dueOf(a).localeCompare(dueOf(b)));
    const items = sorted.slice(0, RAIL_NEXT).map((job) => {
      const state = statusKey(job);
      const label = state ? statusLabel('jobs', state, language) : undefined;
      return {
        id: text(job.id) ?? '',
        title: text(dataOf(job).title) ?? '',
        ...(text(dataOf(job).due) ? { due: text(dataOf(job).due) } : {}),
        ...(state ? { state } : {}),
        ...(label ? { stateLabel: label } : {}),
      };
    });
    return [{ key: 'next', items }];
  };
}

/** The upstream reads of a client's rail; the client record is the primary read. */
export function railParts(clientId: string, language: Language): ScreenPart[] {
  const id = encodeURIComponent(clientId);
  const byClient = `client=${id}&limit=${LIST_LIMIT}`;
  return [
    {
      sections: ['client'],
      service: 'practice',
      call: { path: `/v1/clients/${id}` },
      build: clientSection,
      primary: true,
    },
    {
      sections: ['assignment'],
      service: 'practice',
      call: { path: `/v1/assignments?client=${id}&limit=1` },
      build: assignmentSection,
    },
    {
      sections: ['aml'],
      service: 'compliance',
      call: { path: `/v1/aml-files?client=${id}&limit=1` },
      build: amlSection(language),
    },
    {
      sections: ['fee'],
      service: 'practice',
      call: { path: `/v1/engagements?${byClient}` },
      build: feeSection,
    },
    {
      sections: ['owed'],
      service: 'billing',
      call: { path: `/v1/invoices?${byClient}` },
      build: owedSection,
    },
    {
      sections: ['companies'],
      service: 'practice',
      call: { path: `/v1/entities?${byClient}` },
      build: companiesSection,
    },
    {
      sections: ['next'],
      service: 'work',
      call: { path: `/v1/jobs?${byClient}&sort=due` },
      build: nextSection(language),
    },
  ];
}

const one = (sections: Section[], key: string): Row | undefined =>
  sections.find((s) => s.key === key)?.items?.[0] as Row | undefined;

/** The typed rail from the composed sections. */
export function railOf(clientId: string, sections: Section[], partial: string[]): Row {
  const client = one(sections, 'client') ?? {};
  const assignment = one(sections, 'assignment');
  const aml = one(sections, 'aml');
  const fee = one(sections, 'fee');
  const owed = one(sections, 'owed');
  const { rating, ...amlRest } = aml ?? {};
  const next = (sections.find((s) => s.key === 'next')?.items ?? []) as Row[];
  const companies = sections.find((s) => s.key === 'companies')?.items;
  return {
    clientId,
    status: client.status ?? 'client',
    ...(client.since !== undefined ? { since: client.since } : {}),
    ...(client.riskNote ? { riskNote: client.riskNote } : {}),
    ...(assignment ?? {}),
    ...(aml ? { aml: amlRest } : {}),
    ...(rating ? { risk: rating } : {}),
    ...(fee ? { fee } : {}),
    ...(owed ? { owed } : {}),
    ...(companies ? { companies } : {}),
    next,
    ...(partial.length > 0 ? { partial } : {}),
  };
}
