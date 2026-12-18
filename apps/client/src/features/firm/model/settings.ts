import type {
  AccessLogEntry,
  NotificationFirmDefaults,
  NotificationFirmDefaultsUpdate,
  NotificationPreferences,
  NotificationPreferencesUpdate,
  PenaltyRule,
  RecordEnvelope,
} from '@taxfiller/api-types';
import { localText } from '../../../interview/logic';

export const CHANNELS = ['email', 'push', 'sms', 'viber', 'in_app'] as const;

export interface GridRow {
  eventKey: string;
  label: string;
  locked: boolean;
  /** Per channel: undefined when the key does not use the channel, else the value shown. */
  cells: Record<string, { enabled: boolean; default: boolean } | undefined>;
}

export type Edits = Record<string, boolean>;

export const editKey = (eventKey: string, channel: string) => `${eventKey}|${channel}`;

/** The event x channel grid with the person's pending switches applied. */
export function gridRows(prefs: NotificationPreferences, edits: Edits): GridRow[] {
  return prefs.notifications.map((n) => ({
    eventKey: n.eventKey,
    label: n.label,
    locked: n.locked,
    cells: Object.fromEntries(
      CHANNELS.map((channel) => {
        const state = n.channels.find((c) => c.channel === channel);
        if (!state) return [channel, undefined];
        const edited = edits[editKey(n.eventKey, channel)];
        return [channel, { enabled: edited ?? state.enabled, default: state.default }];
      }),
    ),
  }));
}

/** Only the switches that differ from what is saved, so the service changes nothing else. */
export function settingsChange(
  prefs: NotificationPreferences,
  edits: Edits,
): NotificationPreferencesUpdate['settings'] {
  const out: NonNullable<NotificationPreferencesUpdate['settings']> = [];
  for (const [key, enabled] of Object.entries(edits)) {
    const [eventKey = '', channel = ''] = key.split('|');
    const saved = prefs.notifications
      .find((n) => n.eventKey === eventKey)
      ?.channels.find((c) => c.channel === channel);
    if (saved && saved.enabled !== enabled) out.push({ eventKey, channel, enabled });
  }
  return out;
}

export interface QuietForm {
  enabled: boolean;
  start: string;
  end: string;
}

const CLOCK = /^([01]\d|2[0-3]):[0-5]\d$/;

export function quietProblem(form: QuietForm): 'time' | null {
  return !form.enabled ||
    (CLOCK.test(form.start) && CLOCK.test(form.end) && form.start !== form.end)
    ? null
    : 'time';
}

export function quietBody(form: QuietForm) {
  return form.enabled ? { enabled: true, start: form.start, end: form.end } : { enabled: false };
}

export function quietFormOf(prefs: NotificationPreferences): QuietForm {
  const q = prefs.quietHours;
  return { enabled: q.enabled, start: q.start ?? '22:00', end: q.end ?? '07:00' };
}

export interface AccessRow {
  id: string;
  time: string;
  /** `member`, `contact`, `staff`, `service`, `delegate`, `owner` or `unknown` (a refusal has no relationship). */
  who: string;
  actorId: string;
  service: string;
  permission: string;
  resourceType: string;
  allowed: boolean;
  /** The client group the record was about (AF28); null on older records and on firm-wide ones. */
  clientId: string | null;
}

/** The rows of the firm access log; names are never in the entries, the screen resolves a member id itself. */
export function accessRows(items: AccessLogEntry[]): AccessRow[] {
  return items.map((e) => ({
    id: e.decisionId,
    time: e.time,
    who: e.actor.relationship ?? 'unknown',
    actorId: e.actor.id,
    service: e.service,
    permission: e.permission,
    resourceType: e.resourceType,
    allowed: e.result === 'allow',
    clientId: e.clientId ?? null,
  }));
}

/** `2026-12-09 10:30` in Europe/Sofia from a moment. */
export function momentText(value: string): string {
  const at = new Date(value);
  if (Number.isNaN(at.getTime())) return value;
  const parts = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Europe/Sofia',
    dateStyle: 'short',
    timeStyle: 'short',
  }).format(at);
  return parts;
}

export interface PenaltyRow {
  key: string;
  title: string;
  period: string;
  due: string;
  legalRef: string;
  /** Amounts exactly as the rule pack has them; `undefined` is "not set". */
  min: string | undefined;
  max: string | undefined;
  repeatMax: string | undefined;
  hasPenalty: boolean;
  known: boolean;
  verify: boolean;
}

/** One row per rule and period; the amounts the pack does not know stay unset, never zero. */
export function penaltyRows(rules: PenaltyRule[], lang: 'bg' | 'en'): PenaltyRow[] {
  return rules.map((r) => {
    const p = r.penalty;
    return {
      key: `${r.ruleKey}|${r.period}`,
      title: localText(r.title, lang) || r.ruleKey,
      period: r.period,
      due: r.due,
      legalRef: r.legalRef ?? '',
      min: p?.min ?? undefined,
      max: p?.max ?? undefined,
      repeatMax: p?.repeatMax ?? undefined,
      hasPenalty: p !== null,
      known: p !== null && [p.min, p.max, p.repeatMax].some((v) => v !== null),
      verify: r.verify || p?.verify === true,
    };
  });
}

export interface RiskRow {
  id: string;
  title: string;
  due: string;
  /** The pack's upper bound of the fine for a late filing, as text; `undefined` when the pack gives none. */
  max: string | undefined;
  currency: string;
  legalRef: string;
  verify: boolean;
}

const textOf = (value: unknown): string => (typeof value === 'string' ? value : '');

/**
 * The deadlines the work service sent sorted by risk, in its order (AF42): what a late filing can cost comes from the
 * record's own `penaltyMax` (copied from the rule pack), never from a constant here. Met deadlines are left out.
 */
export function riskRows(records: RecordEnvelope[]): RiskRow[] {
  return records
    .filter((r) => r.status.key !== 'met')
    .map((r) => {
      const d = r.data as Record<string, unknown>;
      const max = textOf(d.penaltyMax);
      return {
        id: r.id,
        title: textOf(d.title) || textOf(d.ruleKey),
        due: textOf(d.due),
        max: max === '' ? undefined : max,
        currency: textOf(d.penaltyCurrency),
        legalRef: textOf(d.penaltyRef),
        verify: d.penaltyVerify !== false,
      };
    });
}

export interface DefaultsRow {
  eventKey: string;
  label: string;
  locked: boolean;
  /** Per channel the key allows: what members get who have not chosen, and whether the firm changed the catalogue default. */
  cells: Record<string, { enabled: boolean; overridden: boolean } | undefined>;
}

/** The firm's defaults for the grid with the pending switches applied; a locked key has no default to change. */
export function defaultsRows(defaults: NotificationFirmDefaults, edits: Edits): DefaultsRow[] {
  return defaults.notifications.map((n) => ({
    eventKey: n.eventKey,
    label: n.label,
    locked: n.locked,
    cells: Object.fromEntries(
      n.channels.map((c) => {
        const edited = edits[editKey(n.eventKey, c.channel)];
        const enabled = edited ?? c.enabled;
        return [
          c.channel,
          {
            enabled,
            overridden: edited === undefined ? c.overridden : enabled !== c.catalogueDefault,
          },
        ];
      }),
    ),
  }));
}

/**
 * Only what differs from what is saved: a switch set to the catalogue default drops the firm's default
 * (`reset: true`), any other is the firm's default. Nothing here touches a member's own choice.
 */
export function defaultsChange(
  defaults: NotificationFirmDefaults,
  edits: Edits,
): NonNullable<NotificationFirmDefaultsUpdate['settings']> {
  const out: NonNullable<NotificationFirmDefaultsUpdate['settings']> = [];
  for (const [key, enabled] of Object.entries(edits)) {
    const [eventKey = '', channel = ''] = key.split('|');
    const saved = defaults.notifications
      .find((n) => n.eventKey === eventKey)
      ?.channels.find((c) => c.channel === channel);
    if (!saved || saved.enabled === enabled) continue;
    out.push(
      enabled === saved.catalogueDefault
        ? { eventKey, channel, reset: true }
        : { eventKey, channel, enabled },
    );
  }
  return out;
}
