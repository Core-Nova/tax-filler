import { api } from '../../../api/http';
import type { Deletion, DeletionStatus } from '../model/deletion';

export function deletions(status: DeletionStatus): Promise<{ items: Deletion[] }> {
  return api<{ items: Deletion[] }>(`/api/admin/firm-erasures?status=${status}`);
}
