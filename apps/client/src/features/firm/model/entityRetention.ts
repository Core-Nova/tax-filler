import type { BffFirmApi } from '@taxfiller/api-types';
import { ApiError } from '../../../api/client';

/**
 * Retention and deletion per entity (AF28) on the offboarding screen: what a setting says, the form's checks and the
 * copy keys of a dry run or a refusal. The services decide; nothing here grants anything.
 */

type Schemas = BffFirmApi.components['schemas'];
export type ClientRetention = Schemas['ClientRetention'];
export type RetentionEntity = ClientRetention['entities'][number];
export type EntityRetentionSetting = Schemas['EntityRetentionSetting'];
export type EntityRetentionPut = Schemas['EntityRetentionPut'];
export type EntityErasurePlan = Schemas['EntityErasurePlan'];
export type EntityErasure = Schemas['EntityErasure'];

/** The copy key and values of an entity's retention line. */
export function settingLine(setting: EntityRetentionSetting | null | undefined): {
  key: string;
  values?: Record<string, string>;
} {
  if (!setting || setting.keepYears === null || setting.keepYears === undefined) {
    return { key: 'firm.ret.byKind' };
  }
  const years = String(setting.keepYears);
  return setting.closedOn
    ? { key: 'firm.ret.afterClosure', values: { years, date: setting.closedOn } }
    : { key: 'firm.ret.afterYear', values: { years } };
}

export interface RetentionForm {
  closedOn: string;
  keepYears: string;
  legalHold: boolean;
}

export function formOf(setting: EntityRetentionSetting | null | undefined): RetentionForm {
  return {
    closedOn: setting?.closedOn ?? '',
    keepYears:
      setting?.keepYears === null || setting?.keepYears === undefined
        ? ''
        : String(setting.keepYears),
    legalHold: setting?.legalHold === true,
  };
}

/** The body to send, or the copy key of the first field that is not valid. */
export function bodyOf(form: RetentionForm): { body: EntityRetentionPut } | { error: string } {
  const closed = form.closedOn.trim();
  const years = form.keepYears.trim();
  if (closed && !/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(closed)) {
    return { error: 'firm.ret.badDate' };
  }
  if (years && !/^\d{1,3}$/.test(years)) return { error: 'firm.ret.badYears' };
  if (years && Number(years) > 100) return { error: 'firm.ret.badYears' };
  return {
    body: {
      closedOn: closed || null,
      keepYears: years ? Number(years) : null,
      legalHold: form.legalHold,
    },
  };
}

/** Whether the run may be asked for: something is due and nothing blocks it. */
export function mayErase(plan: EntityErasurePlan): boolean {
  return plan.due.files > 0 && plan.blockers.length === 0 && plan.partial.length === 0;
}

/** Why a save or a run was refused, as a copy key. */
export function retentionProblem(e: unknown): string {
  const code = e instanceof ApiError ? e.code : undefined;
  const known = ['legal_hold', 'open_files', 'open_work', 'nothing_due', 'work_unavailable'];
  if (code && known.includes(code)) return `firm.ret.blocker.${code}`;
  if (code === 'record_changed') return 'firm.ret.changed';
  if (e instanceof ApiError && e.status === 403) return 'firm.off.partnerOnly';
  return 'firm.off.failed';
}

/** `1.2 MB` style size for the dry run's bytes. */
export function sizeOf(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
