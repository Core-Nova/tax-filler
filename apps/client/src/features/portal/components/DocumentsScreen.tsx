import { useCallback } from 'react';
import { useI18n } from '../../../providers';
import { usePlatform } from '../../../platform';
import type { PickedFile } from '../../../platform/types';
import { FirmFrame } from '../../firm/components/FirmParts';
import { useCopy } from '../../firm/hooks/useCopy';
import { useLoad } from '../../firm/hooks/useLoad';
import { usePortal } from '../hooks/PortalProvider';
import { useUpload } from '../hooks/useUpload';
import { UPLOAD_TYPES } from '../model/documents';
import { uploadSlots } from '../model/todos';
import { DocumentsView, type Slot } from './DocumentsView';
import { EntitySwitcher, PortalGate } from './PortalParts';

/** The Documents tab: the list from the firm, and uploads to the requested items through the camera or the files adapter. */
export function DocumentsScreen() {
  const { api, client } = usePortal();
  const { lang } = useI18n();
  const copyOf = useCopy();
  const platform = usePlatform();
  const key = `${lang}|${client ?? ''}`;
  const docs = useLoad(() => api.documents(client), key);
  const home = useLoad(() => api.home(), lang);
  const upload = useUpload(docs.reload);

  const take = useCallback(
    async (slot: Slot, pick: () => Promise<PickedFile | null>) => {
      const file = await pick();
      if (file) await upload.run(slot.todo.id, slot.itemId, file);
    },
    [upload],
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

  return (
    <FirmFrame title={copyOf('portal.tab.documents')} header={<EntitySwitcher />}>
      <PortalGate load={docs.state} name="documents" onRetry={docs.reload}>
        {(page) => (
          <DocumentsView
            items={page.items}
            slots={home.state.status === 'ready' ? uploadSlots(home.state.data) : []}
            states={upload.states}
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
