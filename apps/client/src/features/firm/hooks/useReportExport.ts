import { useCallback, useState } from 'react';
import { saveTextFile } from '../../account/api/saveFile';
import { useFirm } from './FirmProvider';
import type { ReportParams } from './useReport';
import { type ReportName, usesClient, usesMember, usesPeriod } from '../model/reports';

export type ExportState = 'idle' | 'working' | 'done' | 'failed';

/** Downloads the shown report as a CSV (AF36): same filters as the screen, semicolon and decimal points as the default. */
export function useReportExport(name: ReportName, params: ReportParams) {
  const { api } = useFirm();
  const [state, setState] = useState<ExportState>('idle');
  const start = useCallback(async () => {
    setState('working');
    try {
      const { text, fileName } = await api.exportReport(name, {
        ...(usesPeriod(name) && params.from ? { from: params.from } : {}),
        ...(usesPeriod(name) && params.to ? { to: params.to } : {}),
        ...(usesClient(name) && params.client ? { client: params.client } : {}),
        ...(usesMember(name) && params.member ? { member: params.member } : {}),
      });
      const how = await saveTextFile(fileName, text, 'text/csv;charset=utf-8');
      setState(how === 'cancelled' ? 'idle' : 'done');
    } catch {
      setState('failed');
    }
  }, [api, name, params.from, params.to, params.client, params.member]);
  return { state, start };
}
