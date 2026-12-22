import type { FirmClientRail } from '@taxfiller/api-types';
import { FIRM_ROLES, type FirmRoleName } from '@taxfiller/authz';
import type { RecordUpstream } from '../clients/records.js';
import {
  PLANNER_STATE_TYPES,
  SEARCH_LIMIT,
  SEARCH_TYPES,
  SECTION_LIMIT,
  type FirmClaims,
  type Planner,
  type Report,
  type Screen,
  type SearchHit,
  type SearchResult,
  type Section,
  type Today,
} from '../models/firm.js';
import type { FirmService, Language } from '../models/records.js';
import type { UpstreamResponse } from '../upstream.js';
import { fanOut, type PartLogger, type ScreenPart } from './fanOut.js';
import { ONBOARDING_LIMIT, ONBOARDING_LISTS } from './firmOnboarding.js';
import { railOf, railParts } from './firmRail.js';
import { statusLabel, withLabels } from './records.js';
import { JOBS_READ_LIMIT, jobRiskPart, orderJobsByRisk } from './todayRisk.js';

/** Who asks: the member's own token and claims, and the language of the labels. */
export interface FirmCaller {
  token: string;
  claims: FirmClaims;
  language: Language;
}

/** A composed answer, or a refusal of the screen's main read to pass on unchanged. */
export type ScreenOutcome<T> = { ok: true; value: T } | { ok: false; response: UpstreamResponse };

/** The report filters the contract passes on to insights-service (validated by the route). */
export interface ReportFilters {
  from?: string | undefined;
  to?: string | undefined;
  client?: string | undefined;
  member?: string | undefined;
}

export interface FirmScreenOptions {
  /** Deadline per upstream call (2 s). */
  timeoutMs: number;
  log?: PartLogger;
}

const TODAY_SECTIONS = ['my-work', 'waiting-for-review', 'risk', 'my-time'];
const OVERVIEW_LIST_LIMIT = 50;

type Row = Record<string, unknown>;

const isObject = (value: unknown): value is Row => typeof value === 'object' && value !== null;

const counted = (key: string, count: number) => ({ key, count });

/**
 * Today's meetings of the member as the `meetings` section: ids, times and the status key with its label (insights
 * sends no title, place or client name; the app names the client the way it does for every other entry). An older
 * insights-service sends none, read as empty.
 */
function meetingsSection(today: Today, language: Language): Section {
  const items = (today.meetings ?? []).map((meeting) => {
    const label = statusLabel('meetings', meeting.status, language);
    return label ? { ...meeting, statusLabel: label } : { ...meeting };
  });
  return { key: 'meetings', count: items.length, items };
}

/** The Today counts of insights-service as sections; nothing when the body is not a Today. */
export function todaySections(body: unknown, language: Language = 'bg'): Section[] {
  if (!isObject(body) || !isObject(body.myWork)) return [];
  const today = body as unknown as Today;
  const { myWork, waitingForMyReview: review, risk } = today;
  const sections: Section[] = [
    {
      key: 'my-work',
      count: myWork.open,
      items: [
        counted('due-today', myWork.dueToday),
        counted('overdue', myWork.overdue),
        counted('triage', myWork.triage),
      ],
    },
    {
      key: 'waiting-for-review',
      count: review.jobs + review.approvals + review.timesheets,
      items: [
        counted('jobs', review.jobs),
        counted('approvals', review.approvals),
        counted('timesheets', review.timesheets),
      ],
    },
    {
      key: 'risk',
      count: risk.atRisk + risk.missed + risk.amlDue + risk.expiring,
      items: [
        counted('at-risk', risk.atRisk),
        counted('missed', risk.missed),
        counted('aml-due', risk.amlDue),
        counted('expiring', risk.expiring),
      ],
    },
    { key: 'my-time', items: [{ ...today.myTimeThisWeek }] },
  ];
  if (today.invoices) {
    sections.push({
      key: 'invoices',
      count: today.invoices.unpaid,
      items: [counted('unpaid', today.invoices.unpaid), counted('overdue', today.invoices.overdue)],
    });
  }
  sections.push(meetingsSection(today, language));
  return sections;
}

/**
 * Records in a page: from `counts` when the service sent them, else the rows on the page. The services count every
 * status whatever the `status` filter (for tabs), so a page of one `status` takes only that one.
 */
function pageCount(page: Row, items: unknown[], status?: string): number {
  if (!isObject(page.counts)) return items.length;
  if (status !== undefined) {
    const n = page.counts[status];
    return typeof n === 'number' ? n : 0;
  }
  return Object.values(page.counts).reduce<number>(
    (sum, n) => sum + (typeof n === 'number' ? n : 0),
    0,
  );
}

/** A builder for a section holding one page of labelled record envelopes of `type`, filtered to `status` if given. */
export function pageSection(key: string, type: string, language: Language, status?: string) {
  return (body: unknown): Section[] => {
    const page = withLabels(body, type, language);
    if (!isObject(page) || !Array.isArray(page.items)) return [];
    return [{ key, count: pageCount(page, page.items, status), items: page.items as Row[] }];
  };
}

/** A builder for a section holding one labelled record envelope of `type`. */
export function recordSection(key: string, type: string, language: Language) {
  return (body: unknown): Section[] => {
    const record = withLabels(body, type, language);
    return isObject(record) ? [{ key, count: 1, items: [record] }] : [];
  };
}

/** The planner's items (with the label of their state) and each member's capacity. */
export function plannerSections(body: unknown, language: Language): Section[] {
  if (!isObject(body) || !Array.isArray(body.items)) return [];
  const planner = body as unknown as Planner;
  const items = planner.items.map((item) => {
    const type = PLANNER_STATE_TYPES[item.kind];
    const label = type && item.state ? statusLabel(type, item.state, language) : undefined;
    return label ? { ...item, stateLabel: label } : { ...item };
  });
  return [
    { key: 'items', count: items.length, items },
    {
      key: 'capacity',
      count: planner.capacity.length,
      items: planner.capacity.map((c) => ({ ...c })),
    },
  ];
}

/** A report's rows, and its totals when it has any. */
export function reportSections(body: unknown): Section[] {
  if (!isObject(body) || !Array.isArray(body.rows)) return [];
  const report = body as unknown as Report;
  const rows = report.rows.map((row) => ({ ...(row as Row) }));
  const sections: Section[] = [{ key: 'rows', count: rows.length, items: rows }];
  if (report.totals) sections.push({ key: 'totals', items: [{ ...report.totals }] });
  // the report's own `partial` (`amounts`: billing did not answer) reaches the screen as a `partial` section of names
  const names = Array.isArray(report.partial)
    ? report.partial.filter((n) => typeof n === 'string')
    : [];
  if (names.length > 0) sections.push({ key: 'partial', items: names.map((name) => ({ name })) });
  return sections;
}

/** Search hits as the contract's `{type, id, title}` (plus client and state); hit types the BFF does not know are dropped. */
export function searchItems(body: unknown, language: Language): SearchResult['items'] {
  if (!isObject(body) || !Array.isArray(body.items)) return [];
  return (body.items as SearchHit[]).flatMap((hit) => {
    const type = SEARCH_TYPES[hit.type];
    if (!type) return [];
    const stateLabel = hit.state ? statusLabel(type, hit.state, language) : undefined;
    return [
      {
        type,
        id: hit.id,
        title: hit.label,
        ...(hit.clientId ? { clientId: hit.clientId } : {}),
        ...(hit.state ? { state: hit.state } : {}),
        ...(stateLabel ? { stateLabel } : {}),
      },
    ];
  });
}

/** The Monday of an ISO week (`2026-W50`) as `YYYY-MM-DD`, or undefined when the year has no such week. */
export function isoWeekMonday(week: string): string | undefined {
  const match = /^(\d{4})-W(\d{2})$/.exec(week);
  if (!match) return undefined;
  const year = Number(match[1]);
  const number = Number(match[2]);
  const jan4 = new Date(Date.UTC(year, 0, 4));
  const mondayOfWeek1 = jan4.getTime() - ((jan4.getUTCDay() + 6) % 7) * 86_400_000;
  const monday = new Date(mondayOfWeek1 + (number - 1) * 7 * 86_400_000);
  const thursday = new Date(monday.getTime() + 3 * 86_400_000);
  if (number < 1 || thursday.getUTCFullYear() !== year) return undefined;
  return monday.toISOString().slice(0, 10);
}

/** Whether one of the member's firm roles holds `permission` (only to know which sections a failure hides). */
function rolesHold(roles: string[], permission: string): boolean {
  return roles.some((role) =>
    (FIRM_ROLES[role as FirmRoleName]?.permissions as readonly string[] | undefined)?.includes(
      permission,
    ),
  );
}

function query(params: Record<string, string | number | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined) search.set(key, String(value));
  }
  return search.toString();
}

function listPart(
  key: string,
  service: FirmService,
  type: string,
  params: Record<string, string | number | undefined>,
  language: Language,
): ScreenPart {
  return {
    sections: [key],
    service,
    call: { path: `/v1/${type}?${query(params)}` },
    build: pageSection(key, type, language, params.status?.toString()),
  };
}

/** One list of the triage inbox (conversation-service). */
function triagePart(
  key: string,
  params: Record<string, string>,
  language: Language,
  client?: string,
): ScreenPart {
  return listPart(
    key,
    'conversation',
    'triage-items',
    { ...params, ...(client ? { client } : {}), limit: SECTION_LIMIT },
    language,
  );
}

/**
 * The composed firm screens (bff-firm.yaml `firm-screens`): each reads the owning services in parallel with the
 * member's own token, a deadline per call, and reports a failed part in `partial` instead of failing the screen. The
 * services filter by firm and client access; the BFF only joins and labels.
 */
/** A CSV is built in one piece, so it gets more time than a screen's part. */
const EXPORT_DEADLINE_FACTOR = 5;

export class FirmScreenService {
  constructor(
    private readonly upstream: RecordUpstream,
    private readonly options: FirmScreenOptions,
  ) {}

  async today(caller: FirmCaller): Promise<ScreenOutcome<Screen>> {
    const { memberId, roles } = caller.claims;
    const counts = rolesHold(roles, 'invoice.read')
      ? [...TODAY_SECTIONS, 'invoices', 'meetings']
      : [...TODAY_SECTIONS, 'meetings'];
    const outcome = await this.screen(caller.token, [
      {
        sections: counts,
        service: 'insights',
        call: { path: `/v1/today/${encodeURIComponent(memberId)}` },
        build: (body) => todaySections(body, caller.language),
      },
      listPart(
        'my-jobs',
        'work',
        'jobs',
        { assignee: memberId, limit: JOBS_READ_LIMIT },
        caller.language,
      ),
      jobRiskPart(),
      listPart(
        'my-triage',
        'conversation',
        'triage-items',
        { status: 'assigned', assignee: memberId, limit: SECTION_LIMIT },
        caller.language,
      ),
    ]);
    if (!outcome.ok) return outcome;
    const [sections, partial] = orderJobsByRisk(
      outcome.value.sections,
      outcome.value.partial ?? [],
    );
    return { ok: true, value: partial.length > 0 ? { sections, partial } : { sections } };
  }

  /** The triage lists; with `client` every list is that client group's own (the service filters, never the app). */
  async triage(caller: FirmCaller, client?: string): Promise<ScreenOutcome<Screen>> {
    const { memberId } = caller.claims;
    const { language } = caller;
    return this.screen(caller.token, [
      { ...triagePart('new', { status: 'new' }, language, client), primary: true },
      triagePart('assigned-to-me', { status: 'assigned', assignee: memberId }, language, client),
      triagePart('snoozed', { status: 'snoozed' }, language, client),
      triagePart('waiting', { status: 'waiting' }, language, client),
      triagePart('overdue', { overdue: 'true' }, language, client),
    ]);
  }

  async planner(caller: FirmCaller, monday: string): Promise<ScreenOutcome<Screen>> {
    return this.screen(caller.token, [
      {
        sections: ['items', 'capacity'],
        service: 'insights',
        call: { path: `/v1/planner?${query({ week: monday })}` },
        build: (body) => plannerSections(body, caller.language),
        primary: true,
      },
    ]);
  }

  async report(
    caller: FirmCaller,
    name: string,
    filters: ReportFilters,
  ): Promise<ScreenOutcome<Screen>> {
    const params = query({ ...filters });
    return this.screen(caller.token, [
      {
        sections: ['rows', 'totals'],
        service: 'insights',
        call: { path: `/v1/reports/${encodeURIComponent(name)}${params ? `?${params}` : ''}` },
        build: reportSections,
        primary: true,
      },
    ]);
  }

  /** The CSV of a report, as insights-service built it (AF36). Not a screen: the answer carries the file or the refusal. */
  async reportExport(
    caller: FirmCaller,
    name: string,
    filters: ReportFilters & { delimiter?: string | undefined; decimal?: string | undefined },
  ): Promise<UpstreamResponse> {
    const params = query({ ...filters });
    return this.upstream.call('insights', caller.token, {
      method: 'GET',
      path: `/v1/reports/${encodeURIComponent(name)}/export${params ? `?${params}` : ''}`,
      headers: { accept: 'text/csv' },
      timeoutMs: this.options.timeoutMs * EXPORT_DEADLINE_FACTOR,
    });
  }

  async clientOverview(caller: FirmCaller, clientId: string): Promise<ScreenOutcome<Screen>> {
    const { language } = caller;
    const byClient = { client: clientId, limit: OVERVIEW_LIST_LIMIT };
    const recent = { client: clientId, limit: SECTION_LIMIT };
    return this.screen(caller.token, [
      {
        sections: ['group'],
        service: 'practice',
        call: { path: `/v1/clients/${encodeURIComponent(clientId)}` },
        build: recordSection('group', 'clients', language),
        primary: true,
      },
      listPart('entities', 'practice', 'entities', byClient, language),
      listPart('people', 'practice', 'contacts', byClient, language),
      listPart('facts', 'practice', 'facts', byClient, language),
      listPart('jobs', 'work', 'jobs', recent, language),
      listPart('requests', 'work', 'requests', recent, language),
      listPart('invoices', 'billing', 'invoices', recent, language),
    ]);
  }

  /**
   * The onboarding board (enquiry to active client): one page of each list in `ONBOARDING_LISTS`. The leads read
   * decides (404 while `firm.crm` is off); the other lists degrade to `partial` or are left out when not readable.
   */
  async onboarding(caller: FirmCaller): Promise<ScreenOutcome<Screen>> {
    const parts = ONBOARDING_LISTS.map((list, index) => ({
      ...listPart(
        list.key,
        list.service,
        list.type,
        { status: list.status, limit: ONBOARDING_LIMIT },
        caller.language,
      ),
      ...(index === 0 ? { primary: true } : {}),
    }));
    return this.screen(caller.token, parts);
  }

  /** The at-a-glance rail of a client page (AF50): the client read decides, a failed part is named in `partial`. */
  async clientRail(caller: FirmCaller, clientId: string): Promise<ScreenOutcome<FirmClientRail>> {
    const result = await fanOut(
      this.upstream,
      caller.token,
      railParts(clientId, caller.language),
      this.options,
    );
    if (!result.ok) return result;
    return { ok: true, value: railOf(clientId, result.sections, result.partial) as FirmClientRail };
  }

  /** Global search through insights-service; a failure is an empty result with `partial: [search]`. */
  async search(caller: FirmCaller, q: string): Promise<ScreenOutcome<SearchResult>> {
    const outcome = await this.screen(caller.token, [
      {
        sections: ['search'],
        service: 'insights',
        call: { path: `/v1/search?${query({ q, limit: SEARCH_LIMIT })}` },
        build: (body) => [{ key: 'search', items: searchItems(body, caller.language) }],
        primary: true,
      },
    ]);
    if (!outcome.ok) return outcome;
    const items = (outcome.value.sections[0]?.items ?? []) as SearchResult['items'];
    const partial = outcome.value.partial;
    return { ok: true, value: partial ? { items, partial } : { items } };
  }

  private async screen(token: string, parts: ScreenPart[]): Promise<ScreenOutcome<Screen>> {
    const result = await fanOut(this.upstream, token, parts, this.options);
    if (!result.ok) return result;
    const { sections, partial } = result;
    return { ok: true, value: partial.length > 0 ? { sections, partial } : { sections } };
  }
}
