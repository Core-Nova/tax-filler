import type {
  AddServicesResult,
  CatalogueService,
  CatalogueServiceDetail,
  ServiceCatalogue,
} from '@taxfiller/api-types';
import type { Language } from '../../../i18n/messages';
import { localText } from '../../../interview/logic';

/** How often the work of a service comes back; `once` and `event` work is started for a client on a date. */
export const FREQUENCIES = ['monthly', 'quarterly', 'yearly', 'once', 'event'] as const;
export type Frequency = (typeof FREQUENCIES)[number];

/** Whether work of this kind is started by a person on a date instead of being made for each period. */
export const isOnDemand = (recurrence: string | undefined): boolean =>
  recurrence === 'once' || recurrence === 'event';

/** What the firm has of a ready-made service: nothing, the service in its catalogue, or one it retired. */
export type Owned = 'none' | 'live' | 'retired';

export const ownedOf = (service: Pick<CatalogueService, 'firmService'>): Owned =>
  service.firmService?.status ?? 'none';

export interface CatalogueFilter {
  text: string;
  /** A group key, or '' for all. */
  group: string;
  /** A frequency, or '' for all. */
  recurrence: string;
}

export const NO_FILTER: CatalogueFilter = { text: '', group: '', recurrence: '' };

const fold = (text: string) => text.trim().toLocaleLowerCase('bg');

/** Every typed word somewhere in the name or description, in either language. */
function matchesText(service: CatalogueService, text: string): boolean {
  const words = fold(text).split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const { name, description } = service;
  const haystack = fold([name.bg, name.en, description.bg, description.en].join(' '));
  return words.every((word) => haystack.includes(word));
}

export interface ServiceGroup {
  key: string;
  title: string;
  services: CatalogueService[];
}

/** The services that fit the filter, in the catalogue's groups and order; a group without any is left out. */
export function groupedServices(
  catalogue: ServiceCatalogue,
  filter: CatalogueFilter,
  lang: Language,
): ServiceGroup[] {
  const shown = catalogue.items.filter(
    (s) =>
      (filter.group === '' || s.group === filter.group) &&
      (filter.recurrence === '' || s.recurrence === filter.recurrence) &&
      matchesText(s, filter.text),
  );
  return catalogue.groups
    .map((g) => ({
      key: g.key,
      title: localText(g.name, lang),
      services: shown.filter((s) => s.group === g.key),
    }))
    .filter((g) => g.services.length > 0);
}

/** The keys chosen that the firm does not have yet, in the order of the catalogue. */
export function addableKeys(catalogue: ServiceCatalogue, chosen: ReadonlySet<string>): string[] {
  return catalogue.items
    .filter((s) => chosen.has(s.key) && ownedOf(s) === 'none')
    .map((s) => s.key);
}

/** The set with the key in it, or without it when it was there. */
export function toggledKey(chosen: ReadonlySet<string>, key: string): Set<string> {
  const next = new Set(chosen);
  if (!next.delete(key)) next.add(key);
  return next;
}

/** One sentence about an addition: its copy key and values. */
export interface ResultLine {
  key: string;
  values?: Record<string, string>;
  tone: 'ok' | 'warn';
}

/** What an addition did, said for each of its two steps: a half that failed is never hidden behind the other. */
export function addResultLines(result: AddServicesResult): ResultLine[] {
  const { services, templates } = result;
  const lines: ResultLine[] = [
    {
      key: 'firm.cat.result.services',
      values: {
        created: String(services.created.length),
        skipped: String(services.skipped.length),
      },
      tone: 'ok',
    },
  ];
  if (templates.status === 'failed') {
    return [...lines, { key: 'firm.cat.result.templatesFailed', tone: 'warn' }];
  }
  if (templates.status === 'off') {
    return [...lines, { key: 'firm.cat.result.templatesOff', tone: 'warn' }];
  }
  lines.push({
    key: 'firm.cat.result.templates',
    values: { created: String(templates.created), skipped: String(templates.skipped) },
    tone: 'ok',
  });
  if (templates.ruleFallbacks.length > 0) {
    lines.push({
      key: 'firm.cat.result.fallbacks',
      values: { count: String(templates.ruleFallbacks.length) },
      tone: 'warn',
    });
  }
  return lines;
}

/** The names of a service's dates; `unnamed` counts the rules no rule pack of the year holds yet. */
export function deadlineNames(
  detail: Pick<CatalogueServiceDetail, 'deadlineTitles'>,
  lang: Language,
): { names: string[]; unnamed: number } {
  const names = detail.deadlineTitles
    .map((d) => (d.title ? localText(d.title, lang) : ''))
    .filter((name) => name !== '');
  return { names, unnamed: detail.deadlineTitles.length - names.length };
}
