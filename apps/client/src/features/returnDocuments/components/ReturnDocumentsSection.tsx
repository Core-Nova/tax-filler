import { useFlag } from '../../flags/useFlag';
import { RequestChecklists, type ChecklistUpload } from '../../portal/components/RequestChecklist';
import type { Checklist } from '../../portal/model/requests';
import { ReturnDocuments } from './ReturnDocuments';

/**
 * The checklists part of the portal Documents tab (AF58): with the flag `portal.return_documents` off the old
 * checklists as they were; on, the return's list with her moves first, and the checklists of other requests below it.
 */
export function ReturnDocumentsSection({
  items,
  upload,
  tick,
}: Readonly<{ items: Checklist[]; upload: ChecklistUpload; tick: number }>) {
  const on = useFlag('portal.return_documents');
  if (!on) return <RequestChecklists items={items} upload={upload} />;
  return (
    <>
      <ReturnDocuments upload={upload} tick={tick} />
      <RequestChecklists items={items.filter((c) => c.kind !== 'return')} upload={upload} />
    </>
  );
}
