import type { ReactNode } from 'react';
import { FlatList, View } from 'react-native';
import { Card, Text } from '../../../components/ui';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import { StatusChip } from '../../records/components/PanelParts';
import { useCopy } from '../../firm/hooks/useCopy';
import { ChipButton } from '../../firm/components/FirmParts';
import type { UploadState } from '../hooks/useUpload';
import { documentRow } from '../model/documents';
import { uploadLine } from '../model/uploadLine';
import type { PortalTodo, RecordEnvelope } from '../model/types';

export interface Slot {
  todo: PortalTodo;
  itemId: string;
}

interface UploadProps {
  slots: Slot[];
  states: Record<string, UploadState>;
  /** Why an item failed or was refused (an error code), by item id. */
  reasons?: Record<string, string>;
  canCamera: boolean;
  canFile: boolean;
  onCamera: (slot: Slot) => void;
  onFile: (slot: Slot) => void;
}

function SlotCard({
  slot,
  states,
  reasons,
  canCamera,
  canFile,
  onCamera,
  onFile,
}: UploadProps & { slot: Slot }) {
  const colors = useColors();
  const copyOf = useCopy();
  const { errorText } = useI18n();
  const state = states[slot.itemId];
  const busy = state === 'uploading';
  return (
    <Card>
      <View style={{ gap: space.sm }} testID={`slot-${slot.itemId}`}>
        <Text variant="answer">{slot.todo.title}</Text>
        {state ? (
          <Text
            testID={`upload-${state}-${slot.itemId}`}
            color={
              state === 'done' ? colors.success : state === 'uploading' ? colors.text : colors.error
            }
            accessibilityRole={state === 'failed' || state === 'refused' ? 'alert' : 'text'}
          >
            {uploadLine(state, reasons?.[slot.itemId], { copy: copyOf, error: errorText })}
          </Text>
        ) : null}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
          {canCamera ? (
            <ChipButton
              testID={`camera-${slot.itemId}`}
              label={copyOf('portal.upload.camera')}
              disabled={busy}
              onPress={() => onCamera(slot)}
            />
          ) : null}
          {canFile ? (
            <ChipButton
              testID={`file-${slot.itemId}`}
              label={copyOf('portal.upload.file')}
              disabled={busy}
              onPress={() => onFile(slot)}
            />
          ) : null}
        </View>
      </View>
    </Card>
  );
}

function DocumentCard({ record }: { record: RecordEnvelope }) {
  const { lang } = useI18n();
  const colors = useColors();
  const row = documentRow(record, lang);
  return (
    <Card>
      <View style={{ gap: space.xs }} testID={`doc-${row.id}`}>
        <Text variant="answer">{row.name}</Text>
        {row.uploaded ? (
          <Text variant="caption" color={colors.textSecondary}>
            {row.uploaded}
          </Text>
        ) : null}
        <StatusChip status={{ key: row.statusLabel, label: row.statusLabel, tone: row.tone }} />
      </View>
    </Card>
  );
}

/** Documents: the requested items with Take photo and Choose file, then the shared and uploaded files. */
export function DocumentsView({
  items,
  checklists,
  ...upload
}: UploadProps & { items: RecordEnvelope[]; checklists?: ReactNode }) {
  const copyOf = useCopy();
  return (
    <FlatList
      testID="documents-list"
      style={{ flex: 1 }}
      contentContainerStyle={{ gap: space.md, paddingBottom: space.xl }}
      data={items}
      keyExtractor={(record) => record.id}
      ListHeaderComponent={
        upload.slots.length > 0 || checklists ? (
          <View>
            {checklists}
            {upload.slots.length > 0 ? (
              <View style={{ gap: space.md, paddingBottom: space.md }}>
                <Text variant="label">{copyOf('portal.documents.requested')}</Text>
                {upload.slots.map((slot) => (
                  <SlotCard key={slot.itemId} slot={slot} {...upload} />
                ))}
              </View>
            ) : null}
          </View>
        ) : undefined
      }
      ListEmptyComponent={<Text testID="documents-empty">{copyOf('portal.documents.empty')}</Text>}
      renderItem={({ item }) => <DocumentCard record={item} />}
    />
  );
}
