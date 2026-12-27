import type { AccountingApi } from '@taxfiller/api-types';
import type { RecordUpstream } from '../clients/records.js';
import type { Language } from '../models/records.js';
import type { ScreenOutcome } from './firmScreens.js';
import { withLabels } from './records.js';
import { mapLimited, readPages } from './upstreamPages.js';
import { getCall, monthViewCall } from './vatCalls.js';
import { vatDueDates, type VatDue } from './vatDue.js';

type Schemas = AccountingApi.components['schemas'];
type Period = Schemas['VatPeriod'];
type Profile = Schemas['AccountingProfile'];
type MonthView = Schemas['VatMonthView'];

const PAGE = 100;
/** Records read for the firm's month: 1,000 months or profiles; past it the answer says `truncated`. */
const MAX_PAGES = 10;
/** Month views asked at the same time: each is a computation in tax-engine. */
const VIEWS_AT_ONCE = 4;

/** What stands in the way of a month: the steps that miss, and the findings that block filing. */
interface MonthResult {
  outcome: Schemas['VatReturnOutcome'] | null;
  currency: string | null;
  missing: Schemas['VatMissingItem'][];
  blockingFindings: number;
  warnings: number;
  engineProblem: string | null;
}

export interface VatMonthItem {
  id: string;
  period: string;
  status: Period['status'];
  due: VatDue | null;
  closes: number;
  /** Null when the month could not be read now; the state above is still right. */
  result: MonthResult | null;
}

interface VatFirmMonthRow {
  entityId: string;
  clientId: string;
  /** Null when practice-service did not answer or does not show the entity. */
  entityName: string | null;
  vatNumber: string | null;
  /** Null: the entity is registered in that month and nobody has opened it. */
  periodId: string | null;
  status: Period['status'] | null;
  checkedBy: string | null;
}

export interface VatFirmMonth {
  period: string;
  due: VatDue | null;
  items: VatFirmMonthRow[];
  /** There are more months or profiles than were read. */
  truncated: boolean;
}

function resultOf(view: MonthView): MonthResult {
  const findings = view.return?.findings ?? [];
  const blocking = findings.filter((f) => f.severity === 'blocks_filing').length;
  return {
    outcome: view.return?.outcome ?? null,
    currency: view.return?.currency ?? null,
    missing: view.missing,
    blockingFindings: blocking,
    warnings: findings.length - blocking,
    engineProblem: view.engineProblem ?? null,
  };
}

/** The VAT registration of a profile that is in force on some day of the month, or undefined. */
export function registrationIn(profile: Profile, period: string) {
  const first = `${period}-01`;
  const last = `${period}-31`;
  return profile.data.vatRegistrations.find((r) => r.from <= last && (!r.to || r.to >= first));
}

/**
 * The lists of VAT months (TX17). accounting-service lists months without their amounts, so a client's list asks for the
 * view of each month on the page; the firm's month does not (it would be one computation per client) and so says the
 * state only.
 */
export class VatMonthService {
  constructor(private readonly upstream: RecordUpstream) {}

  /** One entity's months, newest first, with due date, result and what blocks each. */
  async ofEntity(
    caller: { token: string; language: Language },
    query: { entity: string; limit: number; cursor?: string | undefined },
  ): Promise<ScreenOutcome<{ items: VatMonthItem[]; nextCursor: string | null }>> {
    const list = getCall('/v1/vat/periods', query);
    const response = await this.upstream.call('accounting', caller.token, list);
    if (response.status !== 200) return { ok: false, response };
    const page = withLabels(response.body, 'vat-periods', caller.language) as {
      items: Period[];
      nextCursor: string | null;
    };
    const [due, results] = await Promise.all([
      vatDueDates(
        this.upstream,
        caller.token,
        page.items.map((p) => p.data.period),
      ),
      mapLimited(page.items, VIEWS_AT_ONCE, (p) => this.result(caller.token, p.id)),
    ]);
    const items = page.items.map((p, index) => ({
      id: p.id,
      period: p.data.period,
      status: p.status,
      due: due.get(p.data.period) ?? null,
      closes: p.data.closes,
      result: results[index] ?? null,
    }));
    return { ok: true, value: { items, nextCursor: page.nextCursor } };
  }

  /** Every entity the member may see that is VAT registered in [period], with the state of its month. */
  async ofFirm(
    caller: { token: string; language: Language },
    period: string,
  ): Promise<ScreenOutcome<VatFirmMonth>> {
    const [months, profiles, names, due] = await Promise.all([
      readPages<Period>(this.upstream, caller.token, list('/v1/vat/periods'), (read) =>
        read.some((p) => p.data.period < period),
      ),
      readPages<Profile>(
        this.upstream,
        caller.token,
        list('/v1/accounting-profiles', { status: 'active' }),
      ),
      this.entityNames(caller.token),
      vatDueDates(this.upstream, caller.token, [period]),
    ]);
    if (!months.ok) return months;
    if (!profiles.ok) return profiles;
    const opened = months.items
      .filter((p) => p.data.period === period)
      .map((p) => withLabels(p, 'vat-periods', caller.language) as Period);
    const items = firmRows(period, opened, profiles.items, names);
    const truncated = months.truncated || profiles.truncated;
    return { ok: true, value: { period, due: due.get(period) ?? null, items, truncated } };
  }

  private async result(token: string, id: string): Promise<MonthResult | null> {
    const res = await this.upstream
      .call('accounting', token, monthViewCall(id))
      .catch(() => undefined);
    return res?.status === 200 ? resultOf(res.body as MonthView) : null;
  }

  /** Names of the entities by id; an empty map when practice-service does not answer (the screen shows a stand-in). */
  private async entityNames(token: string): Promise<Map<string, string>> {
    const read = { ...list('/v1/entities'), service: 'practice' as const };
    const pages = await readPages<{ id: string; data: { name?: unknown } }>(
      this.upstream,
      token,
      read,
    ).catch(() => undefined);
    const items = pages?.ok ? pages.items : [];
    return new Map(items.map((e) => [e.id, typeof e.data.name === 'string' ? e.data.name : '']));
  }
}

const list = (path: string, query: Record<string, string> = {}) => ({
  service: 'accounting' as const,
  path,
  query: { ...query, limit: PAGE },
  maxPages: MAX_PAGES,
});

/** The opened months and, after them, the registered entities whose month nobody has opened. */
function firmRows(
  period: string,
  opened: Period[],
  profiles: Profile[],
  names: Map<string, string>,
): VatFirmMonthRow[] {
  const profileOf = new Map(profiles.map((p) => [p.data.entityId, p]));
  const seen = new Set(opened.map((p) => p.data.entityId));
  const rows = opened.map((month) => {
    const profile = profileOf.get(month.data.entityId);
    return {
      entityId: month.data.entityId,
      clientId: month.data.clientId,
      entityName: names.get(month.data.entityId) || null,
      vatNumber: (profile && registrationIn(profile, period)?.vatNumber) ?? null,
      periodId: month.id,
      status: month.status,
      checkedBy: month.data.checked?.by ?? null,
    };
  });
  const waiting = profiles
    .filter((p) => !seen.has(p.data.entityId) && registrationIn(p, period))
    .map((p) => ({
      entityId: p.data.entityId,
      clientId: p.data.clientId,
      entityName: names.get(p.data.entityId) || null,
      vatNumber: registrationIn(p, period)?.vatNumber ?? null,
      periodId: null,
      status: null,
      checkedBy: null,
    }));
  return [...rows, ...waiting];
}
