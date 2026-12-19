import type { FirmScreen } from '@taxfiller/api-types';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError } from '../../../api/client';
import { useI18n } from '../../../providers';
import { addDays, isoDay } from '../../../i18n/dates';
import { type ReportName, usesClient, usesMember, usesPeriod, validDay } from '../model/reports';
import { useFirm } from './FirmProvider';
import { useLiveRefresh } from './FirmLive';

export type ReportState =
  | { status: 'loading' }
  | { status: 'error'; code: string; forbidden: boolean }
  | { status: 'ready'; screen: FirmScreen };

export interface ReportParams {
  from: string;
  to: string;
  client: string | null;
  member: string | null;
}

/** The default period: the last 30 days up to today. */
export function defaultParams(now: Date): ReportParams {
  const today = isoDay(now);
  return { from: addDays(today, -30), to: today, client: null, member: null };
}

const LIVE_TYPES = ['job', 'invoice', 'timesheet', 'time-entry', 'deadline', 'aml-file'];

/** One report with its parameters; a change of report or parameters reads it again, a bad date does not. */
export function useReport(name: ReportName, params: ReportParams) {
  const { api } = useFirm();
  const { lang } = useI18n();
  const [state, setState] = useState<ReportState>({ status: 'loading' });
  const generation = useRef(0);
  const periodOk = !usesPeriod(name) || (validDay(params.from) && validDay(params.to));

  const read = useCallback(() => {
    if (!periodOk) return;
    const mine = ++generation.current;
    api
      .report(name, {
        ...(usesPeriod(name) && params.from ? { from: params.from } : {}),
        ...(usesPeriod(name) && params.to ? { to: params.to } : {}),
        ...(usesClient(name) && params.client ? { client: params.client } : {}),
        ...(usesMember(name) && params.member ? { member: params.member } : {}),
      })
      .then((screen) => mine === generation.current && setState({ status: 'ready', screen }))
      .catch((e: unknown) => {
        if (mine !== generation.current) return;
        const status = e instanceof ApiError ? e.status : 0;
        const code = e instanceof ApiError ? e.code : 'generic';
        setState({ status: 'error', code, forbidden: status === 403 });
      });
  }, [api, name, params.from, params.to, params.client, params.member, periodOk]);

  useEffect(() => {
    setState({ status: 'loading' });
    read();
    return () => {
      generation.current += 1;
    };
  }, [read, lang]);

  useLiveRefresh(read, LIVE_TYPES);
  return { state, reload: read, periodOk };
}
