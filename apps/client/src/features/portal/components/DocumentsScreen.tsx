import { shrinkForUpload } from '../../../documents/downscale';
import { useCallback, useState } from 'react';
import { useI18n } from '../../../providers';
import { usePlatform } from '../../../platform';
import type { PickedFile } from '../../../platform/types';
import { FirmFrame } from '../../firm/components/FirmParts';
import { useCopy } from '../../../i18n/useCopy';
import { useLoad } from '../../../api/query/useLoad';
import { ReturnDocumentsSection } from '../../returnDocuments/components/ReturnDocumentsSection';
import { useFlag } from '../../flags/useFlag';
import { usePortal } from '../hooks/PortalProvider';
import { usePortalRequestChanged } from '../hooks/usePortalRequestChanged';
import { usePortalRequests } from '../hooks/usePortalRequests';
import { useUpload } from '../hooks/useUpload';
import { UPLOAD_TYPES } from '../model/documents';
import { uploadSlots } from '../model/todos';
import { DocumentsView, type Slot } from './DocumentsView';
import { EntitySwitcher, PortalGate } from './PortalParts';

/** The Documents tab: the list from the firm, and uploads to the requested items through the camera or the files adapter. */
export function DocumentsScreen() {
  const { api, client, view } = usePortal();
  const { lang } = useI18n();
  const copyOf = useCopy();
  const platform = usePlatform();
  // AF27: the files and to-dos of the entity chosen in the header
  const key = `${lang}|${client ?? ''}|${view.entity ?? ''}`;
  const docs = useLoad(() => api.documents(client, null, view.entity), key);
  const home = useLoad(() => api.home(view), key);
  const requests = usePortalRequests();
  const { reload: reloadRequests } = requests;
  const { reload: reloadDocs } = docs;
  // AF58: counts uploads, so the return's document list is read again
  const [uploads, setUploads] = useState(0);
  const returnList = useFlag('portal.return_documents');
  usePortalRequestChanged(
    useCallback(() => {
      reloadDocs();
      reloadRequests();
      setUploads((n) => n + 1);
    }, [reloadDocs, reloadRequests]),
  );
  const upload = useUpload(
    useCallback(() => {
      reloadDocs();
      reloadRequests();
      setUploads((n) => n + 1);
    }, [reloadDocs, reloadRequests]),
  );

  const take = useCallback(
    async (slot: Slot, pick: () => Promise<PickedFile | null>) => {
      const file = await pick();
      if (file)
        await upload.run(slot.todo.id, slot.itemId, await shrinkForUpload(file, platform.files));
    },
    [upload, platform],
  );
  const onCamera = useCallback(
    (slot: Slot) =>
      void take(slot, async () => {
        const permission = await platform.camera.requestPermission();
        return permission === 'granted' ? platform.camera.capturePhoto() : null;
      }),
    [take, platform],
  );
  const onFile = useCallback(
    (slot: Slot) => void take(slot, () => platform.files.pickFile({ accept: UPLOAD_TYPES })),
    [take, platform],
  );

  const fromChecklist = useCallback(
    (pick: () => Promise<PickedFile | null>) => async (requestId: string, itemId: string) => {
      const file = await pick();
      if (file) await upload.run(requestId, itemId, await shrinkForUpload(file, platform.files));
    },
    [upload, platform],
  );
  const checklistUpload = {
    states: upload.states,
    reasons: upload.reasons,
    canCamera: platform.camera.available,
    canFile: platform.files.available,
    onCamera: (requestId: string, itemId: string) =>
      void fromChecklist(async () => {
        const permission = await platform.camera.requestPermission();
        return permission === 'granted' ? platform.camera.capturePhoto() : null;
      })(requestId, itemId),
    onFile: (requestId: string, itemId: string) =>
      void fromChecklist(() => platform.files.pickFile({ accept: UPLOAD_TYPES }))(
        requestId,
        itemId,
      ),
  };

  return (
    <FirmFrame title={copyOf('portal.tab.documents')} header={<EntitySwitcher />}>
      <PortalGate load={docs.state} name="documents" onRetry={docs.reload}>
        {(page) => (
          <DocumentsView
            items={page.items}
            checklists={
              returnList || (requests.data && requests.data.length > 0) ? (
                <ReturnDocumentsSection
                  items={requests.data ?? []}
                  upload={checklistUpload}
                  tick={uploads}
                />
              ) : undefined
            }
            slots={home.state.status === 'ready' ? uploadSlots(home.state.data) : []}
            states={upload.states}
            reasons={upload.reasons}
            canCamera={platform.camera.available}
            canFile={platform.files.available}
            onCamera={onCamera}
            onFile={onFile}
          />
        )}
      </PortalGate>
    </FirmFrame>
  );
}
