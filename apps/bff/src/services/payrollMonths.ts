import type { AccountingApi } from '@taxfiller/api-types';
import type { RecordUpstream } from '../clients/records.js';
import type { Language } from '../models/records.js';
import type { UpstreamResponse } from '../upstream.js';
import { deadlineDays, type DeadlineDay } from './deadlineDays.js';
import { entityNames } from './entityNames.js';
import type { ScreenOutcome } from './firmScreens.js';
import { withLabels } from './records.js';
import { mapLimited, readPages } from './upstreamPages.js';
import { getCall } from './vatCalls.js';

type Schemas = AccountingApi.components['schemas'];
type Run = Schemas['PayrollRun'];
type Totals = Schemas['PayrollRunTotals'];
type Profile = Schemas['AccountingProfile'];
type RunView = Schemas['PayrollRunView'];
type Sheet = Schemas['PayslipList'];
type SheetLine = Schemas['PayslipSummary'];

export interface PayrollCaller {
  token: string;
  language: Language;
}

const RUNS = '/v1/payroll/runs';
const PAGE = 100;
/** Records read for the firm's month: 1,000 months or profiles; past it the answer says `truncated`. */
const MAX_PAGES = 10;
const VIEWS_AT_ONCE = 4;
/** The states a month is still worked on in: only then something can stand in its way. */
const WORKED_ON = new Set(['open', 'checked', 'approved']);
/** The rules of the pack a payroll month waits for. */
const RULES = [
  'declaration_1_monthly',
  'declaration_6_monthly',
  'contributions_payment_monthly',
  'employment_tax_payment_monthly',
];

export type PayrollDueDate = Omit<DeadlineDay, 'period'>;

interface MonthState {
  missing: Schemas['PayrollMissingItem'][];
  blockingFindings: number;
  warnings: number;
  /** Something changed since the month was computed. */
  stale: boolean;
}

export interface PayrollMonthItem {
  id: string;
  period: string;
  status: Run['status'];
  /** The first last day of the month. */
  due: PayrollDueDate | null;
  closes: number;
  currency: string | null;
  totals: Totals | null;
  /** Null for a month that is done, and for one that could not be read now. */
  state: MonthState | null;
}

interface PayrollFirmMonthRow {
  entityId: string;
  clientId: string;
  entityName: string | null;
  /** Null: the profile says the entity has employees and nobody has opened the month. */
  runId: string | null;
  status: Run['status'] | null;
  checkedBy: string | null;
  computed: boolean;
  blocked: boolean;
}

export interface PayrollFirmMonth {
  period: string;
  due: PayrollDueDate[];
  items: PayrollFirmMonthRow[];
  truncated: boolean;
}

interface ComparedMonth {
  runId: string;
  period: string;
  revision: number | null;
  currency: string;
  totals: Totals;
}

export interface PayrollComparison {
  now: ComparedMonth;
  before: ComparedMonth | null;
  rows: {
    ref: string;
    personName: string;
    contractNumber: string | null;
    before: SheetLine | null;
    now: SheetLine | null;
  }[];
}

/**
 * The composed payroll reads (TX18): the months of an employer, one month across the firm, and a month beside the one
 * before. Everything is read with the member's token, so accounting-service decides on each; no answer is kept or logged.
 */
export class PayrollMonthService {
  constructor(private readonly upstream: RecordUpstream) {}

  /** The last days of one month, soonest first; empty, never a guess, when the rules do not answer. */
  async due(token: string, period: string): Promise<PayrollDueDate[]> {
    const days = await deadlineDays(this.upstream, token, RULES, [period]);
    return days.map(dueOf);
  }

  /** One employer's months, newest first. Totals come with the list; only a month in work is read for what blocks it. */
  async ofEntity(
    caller: PayrollCaller,
    query: { entity: string; limit: number; cursor?: string | undefined },
  ): Promise<ScreenOutcome<{ items: PayrollMonthItem[]; nextCursor: string | null }>> {
    const response = await this.upstream.call('accounting', caller.token, getCall(RUNS, query));
    if (response.status !== 200) return { ok: false, response };
    const page = withLabels(response.body, 'payroll-runs', caller.language) as {
      items: Run[];
      nextCursor: string | null;
    };
    const periods = page.items.map((run) => run.data.period);
    const [days, states] = await Promise.all([
      deadlineDays(this.upstream, caller.token, RULES, periods),
      mapLimited(page.items, VIEWS_AT_ONCE, (run) => this.stateOf(caller.token, run)),
    ]);
    const items = page.items.map((run, index) => {
      const first = days.find((day) => day.period === run.data.period);
      return {
        id: run.id,
        period: run.data.period,
        status: run.status,
        due: first ? dueOf(first) : null,
        closes: run.data.closes,
        currency: run.data.computed?.currency ?? null,
        totals: run.data.computed?.totals ?? null,
        state: states[index] ?? null,
      };
    });
    return { ok: true, value: { items, nextCursor: page.nextCursor } };
  }

  /** Every employer the member may see in [period], with the state of its month and no amount. */
  async ofFirm(caller: PayrollCaller, period: string): Promise<ScreenOutcome<PayrollFirmMonth>> {
    const [runs, profiles, names, due] = await Promise.all([
      readPages<Run>(this.upstream, caller.token, list(RUNS), (read) =>
        read.some((run) => run.data.period < period),
      ),
      readPages<Profile>(
        this.upstream,
        caller.token,
        list('/v1/accounting-profiles', { status: 'active' }),
      ),
      entityNames(this.upstream, caller.token),
      this.due(caller.token, period),
    ]);
    if (!runs.ok) return runs;
    if (!profiles.ok) return profiles;
    const opened = runs.items
      .filter((run) => run.data.period === period)
      .map((run) => withLabels(run, 'payroll-runs', caller.language) as Run);
    const items = firmRows(period, opened, profiles.items, names);
    return {
      ok: true,
      value: { period, due, items, truncated: runs.truncated || profiles.truncated },
    };
  }

  /** The month and the month before, contract by contract. */
  async compare(caller: PayrollCaller, id: string): Promise<ScreenOutcome<PayrollComparison>> {
    const { token } = caller;
    const [run, sheet] = await Promise.all([
      this.upstream.call('accounting', token, getCall(`${RUNS}/${id}`)),
      this.upstream.call('accounting', token, getCall(`${RUNS}/${id}/payslips`)),
    ]);
    const refused = [run, sheet].find((response) => response.status !== 200);
    if (refused) return { ok: false, response: refused };
    const { entityId, period } = (run.body as Run).data;
    const month = { id, period, sheet: sheet.body as Sheet };
    const previous = await this.sheetBefore(token, entityId, period);
    if (!previous.ok) return previous;
    return { ok: true, value: comparisonOf(month, previous.value) };
  }

  /** The sheet of the month before [period]; null when it was never opened or never computed. */
  private async sheetBefore(
    token: string,
    entity: string,
    period: string,
  ): Promise<ScreenOutcome<SheetOfMonth | null>> {
    const before = monthBefore(period);
    const runs = await readPages<Run>(this.upstream, token, list(RUNS, { entity }), (read) =>
      read.some((run) => run.data.period <= before),
    );
    if (!runs.ok) return runs;
    const run = runs.items.find((one) => one.data.period === before);
    if (!run) return { ok: true, value: null };
    const response = await this.upstream.call(
      'accounting',
      token,
      getCall(`${RUNS}/${run.id}/payslips`),
    );
    if (isNotComputed(response)) return { ok: true, value: null };
    if (response.status !== 200) return { ok: false, response };
    return { ok: true, value: { id: run.id, period: before, sheet: response.body as Sheet } };
  }

  private async stateOf(token: string, run: Run): Promise<MonthState | null> {
    if (!WORKED_ON.has(run.status.key)) return null;
    const res = await this.upstream
      .call('accounting', token, getCall(`${RUNS}/${run.id}/view`))
      .catch(() => undefined);
    if (res?.status !== 200) return null;
    const view = res.body as RunView;
    const blocking = view.findings.filter((f) => f.severity === 'blocks_filing').length;
    return {
      missing: view.missing,
      blockingFindings: blocking,
      warnings: view.findings.length - blocking,
      stale: view.stale,
    };
  }
}

interface SheetOfMonth {
  id: string;
  period: string;
  sheet: Sheet;
}

const list = (path: string, query: Record<string, string> = {}) => ({
  service: 'accounting' as const,
  path,
  query: { ...query, limit: PAGE },
  maxPages: MAX_PAGES,
});

const dueOf = ({
  rule,
  title,
  date,
  statutory,
  legalRef,
  verify,
}: DeadlineDay): PayrollDueDate => ({
  rule,
  title,
  date,
  statutory,
  legalRef,
  verify,
});

const isNotComputed = (response: UpstreamResponse) =>
  response.status === 409 &&
  (response.body as { code?: unknown } | null)?.code === 'payroll_not_computed';

/** `2026-01` → `2025-12`. */
function monthBefore(period: string): string {
  const [year = 0, month = 1] = period.split('-').map(Number);
  return month === 1
    ? `${String(year - 1)}-12`
    : `${String(year)}-${String(month - 1).padStart(2, '0')}`;
}

/** Whether the profile says the entity has employees on some day of the month. */
function employsIn(profile: Profile, period: string): boolean {
  const first = `${period}-01`;
  const last = `${period}-31`;
  return profile.data.payroll.some(
    (facts) => facts.hasEmployees && facts.from <= last && (!facts.to || facts.to >= first),
  );
}

/** The opened months and, after them, the employers whose month nobody has opened. */
function firmRows(
  period: string,
  opened: Run[],
  profiles: Profile[],
  names: Map<string, string>,
): PayrollFirmMonthRow[] {
  const seen = new Set(opened.map((run) => run.data.entityId));
  const rows = opened.map((run) => ({
    entityId: run.data.entityId,
    clientId: run.data.clientId,
    entityName: names.get(run.data.entityId) || null,
    runId: run.id,
    status: run.status,
    checkedBy: run.data.checked?.by ?? null,
    computed: Boolean(run.data.computed),
    blocked: run.data.computed?.blocked ?? false,
  }));
  const waiting = profiles
    .filter((profile) => !seen.has(profile.data.entityId) && employsIn(profile, period))
    .map((profile) => ({
      entityId: profile.data.entityId,
      clientId: profile.data.clientId,
      entityName: names.get(profile.data.entityId) || null,
      runId: null,
      status: null,
      checkedBy: null,
      computed: false,
      blocked: false,
    }));
  return [...rows, ...waiting];
}

const comparedMonth = ({ id, period, sheet }: SheetOfMonth): ComparedMonth => ({
  runId: id,
  period,
  revision: sheet.revision,
  currency: sheet.currency,
  totals: sheet.totals,
});

const contracts = (sheet: Sheet | undefined) =>
  (sheet?.items ?? []).filter((line) => line.kind === 'employment');

/** Contracts of both months by reference: those of the month in its order, then those that are gone. */
function comparisonOf(now: SheetOfMonth, before: SheetOfMonth | null): PayrollComparison {
  const old = new Map(contracts(before?.sheet).map((line) => [line.ref, line]));
  const current = contracts(now.sheet);
  const kept = new Set(current.map((line) => line.ref));
  const gone = [...old.values()].filter((line) => !kept.has(line.ref));
  const rows = [
    ...current.map((line) => ({ line, before: old.get(line.ref) ?? null, now: line })),
    ...gone.map((line) => ({ line, before: line, now: null })),
  ].map(({ line, ...months }) => ({
    ref: line.ref,
    personName: line.personName,
    contractNumber: line.contractNumber,
    ...months,
  }));
  return { now: comparedMonth(now), before: before ? comparedMonth(before) : null, rows };
}
