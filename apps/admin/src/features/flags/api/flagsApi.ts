import { api } from '../../../api/http';
import type { AdminFlag, FlagChange, FlagRule } from '../model/flag';

export interface FlagList {
  environment: string;
  flags: AdminFlag[];
}

export function listFlags(): Promise<FlagList> {
  return api<FlagList>('/api/admin/flags');
}

export function saveFlagRule(key: string, rule: FlagRule): Promise<unknown> {
  return api<unknown>(`/api/admin/flags/${encodeURIComponent(key)}`, { method: 'PUT', body: rule });
}

export function flagHistory(key: string): Promise<FlagChange[]> {
  return api<FlagChange[]>(`/api/admin/flags/${encodeURIComponent(key)}/history`);
}
