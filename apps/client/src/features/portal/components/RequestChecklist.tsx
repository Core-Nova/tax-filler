import { View } from 'react-native';
import { Card, Text } from '../../../components/ui';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import { ChipButton } from '../../firm/components/FirmParts';
import { useCopy } from '../../firm/hooks/useCopy';
import type { UploadState } from '../hooks/useUpload';
import { uploadLine } from '../model/uploadLine';
import { type Checklist, type ChecklistLine, lineDetail } from '../model/requests';

export interface ChecklistUpload {
  states: Record<string, UploadState>;
  /** Why an item failed or was refused (an error code), by item id. */
  reasons?: Record<string, string>;
  canCamera: boolean;
  canFile: boolean;
  onCamera: (requestId: string, itemId: string) => void;
  onFile: (requestId: string, itemId: string) => void;
}

function LineRow({
  requestId,
  line,
  upload,
}: {
  requestId: string;
  line: ChecklistLine;
  upload: ChecklistUpload;
}) {
  const colors = useColors();
  const copyOf = useCopy();
  const { errorText } = useI18n();
  const state = upload.states[line.id];
  const busy = state === 'uploading';
  const detail = lineDetail(line);
  return (
    <View style={{ gap: space.xs }} testID={`checklist-line-${line.id}`}>
      <Text variant="answer">
        {line.required ? line.title : `${line.title} (${copyOf('portal.checklist.optional')})`}
      </Text>
      {detail ? (
        <Text variant="caption" color={colors.textSecondary}>
          {detail}
        </Text>
      ) : null}
      {line.received ? (
        <Text color={colors.success} testID={`checklist-received-${line.id}`}>
          {copyOf('portal.checklist.received')}
        </Text>
      ) : null}
      {state && state !== 'done' ? (
        <Text
          testID={`upload-${state}-${line.id}`}
          color={state === 'uploading' ? colors.text : colors.error}
          accessibilityRole={state === 'uploading' ? 'text' : 'alert'}
        >
          {uploadLine(state, upload.reasons?.[line.id], { copy: copyOf, error: errorText })}
        </Text>
      ) : null}
      {!line.received ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
          {upload.canCamera ? (
            <ChipButton
              testID={`camera-${line.id}`}
              label={copyOf('portal.upload.camera')}
              disabled={busy}
              onPress={() => upload.onCamera(requestId, line.id)}
            />
          ) : null}
          {upload.canFile ? (
            <ChipButton
              testID={`file-${line.id}`}
              label={copyOf('portal.upload.file')}
              disabled={busy}
              onPress={() => upload.onFile(requestId, line.id)}
            />
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

/** One request: its title, how far it is and a line each with an upload (AF09). */
function ChecklistCard({ checklist, upload }: { checklist: Checklist; upload: ChecklistUpload }) {
  const colors = useColors();
  const copyOf = useCopy();
  return (
    <Card>
      <View style={{ gap: space.md }} testID={`checklist-${checklist.id}`}>
        {checklist.title ? <Text variant="answer">{checklist.title}</Text> : null}
        <Text
          testID={`checklist-progress-${checklist.id}`}
          color={checklist.status === 'complete' ? colors.success : colors.textSecondary}
        >
          {checklist.status === 'complete'
            ? copyOf('portal.checklist.complete')
            : copyOf('portal.checklist.progress', {
                received: String(checklist.progress.received),
                required: String(checklist.progress.required),
              })}
        </Text>
        {checklist.due && checklist.status !== 'complete' ? (
          <Text variant="caption" color={colors.textSecondary}>
            {copyOf('portal.checklist.due', { date: checklist.due })}
          </Text>
        ) : null}
        {checklist.lines.map((line) => (
          <LineRow key={line.id} requestId={checklist.id} line={line} upload={upload} />
        ))}
      </View>
    </Card>
  );
}

/** The Documents tab's checklists (AF09); nothing when the firm sent none. */
export function RequestChecklists({
  items,
  upload,
}: {
  items: Checklist[];
  upload: ChecklistUpload;
}) {
  const copyOf = useCopy();
  if (items.length === 0) return null;
  return (
    <View style={{ gap: space.md, paddingBottom: space.md }} testID="checklists">
      <Text variant="label">{copyOf('portal.checklist.title')}</Text>
      {items.map((checklist) => (
        <ChecklistCard key={checklist.id} checklist={checklist} upload={upload} />
      ))}
    </View>
  );
}
