import { api } from '../../../api/http';
import type { PackChange, PackRegistry, PackStatus } from '../model/packs';

const BASE = '/api/admin/packs';
const enc = encodeURIComponent;

export interface OpenDates {
  opensAt: string | null;
  closesAt: string | null;
}

export function packRegistry(): Promise<PackRegistry> {
  return api<PackRegistry>(BASE);
}

export function publishReleased(
  country: string,
  taxYear: number,
  packVersion: string,
  dates: OpenDates,
): Promise<PackChange> {
  return api<PackChange>(`${BASE}/releases`, {
    method: 'POST',
    body: { country, taxYear, packVersion, ...dates },
  });
}

export function publishUpload(bundle: string, dates: OpenDates): Promise<PackChange> {
  return api<PackChange>(`${BASE}/uploads`, { method: 'POST', body: { bundle, ...dates } });
}

export function requestStatus(
  packId: string,
  status: PackStatus,
  dates: OpenDates,
): Promise<PackChange> {
  return api<PackChange>(`${BASE}/${enc(packId)}/status`, {
    method: 'POST',
    body: { status, ...dates },
  });
}

export function decideChange(
  changeId: string,
  decision: 'approve' | 'reject',
): Promise<PackChange> {
  return api<PackChange>(`${BASE}/changes/${enc(changeId)}/${decision}`, { method: 'POST' });
}
