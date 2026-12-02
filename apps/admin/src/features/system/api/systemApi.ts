import { api } from '../../../api/http';
import type { SystemVersions } from '../model/system';

export function systemVersions(): Promise<SystemVersions> {
  return api<SystemVersions>('/api/admin/system/versions');
}
