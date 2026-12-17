import { useCallback } from 'react';
import { View } from 'react-native';
import type { Api } from '../../../api/client';
import { pickFiles } from '../../../documents/io';
import { space } from '../../../theme/tokens';
import { useDropUpload } from '../hooks/useDropUpload';
import { useFileDrop } from '../hooks/useFileDrop';
import { DropArea } from './DropArea';
import { DropResults } from './DropResults';

/**
 * Documents page, web: the drop area and the list of what was given to it. Dropped and chosen
 * files take the same path as the file input of the capture sheet: the same checks, the same
 * upload and the same error texts, file by file.
 */
export function DocumentDropZone({
  api,
  caseId,
  onUploaded,
}: {
  api: Api;
  caseId: () => string | undefined;
  onUploaded: () => void;
}) {
  const { items, add, clear, retry, cancel, overall } = useDropUpload({ api, caseId, onUploaded });
  const { areaRef, dragging, over } = useFileDrop((files) => void add(files), true);
  const choose = useCallback(() => void pickFiles().then((files) => add(files)), [add]);
  return (
    <View style={{ gap: space.md }}>
      <DropArea areaRef={areaRef} dragging={dragging} over={over} onChoose={choose} />
      <DropResults
        items={items}
        overall={overall}
        onClear={clear}
        onRetry={retry}
        onCancel={cancel}
      />
    </View>
  );
}
