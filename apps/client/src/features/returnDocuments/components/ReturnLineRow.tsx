import { useState } from 'react';
import { View } from 'react-native';
import { Text } from '../../../components/ui';
import { localText } from '../../../interview/logic';
import { useColors, useI18n } from '../../../providers';
import { useCopy } from '../../../i18n/useCopy';
import { formatDate } from '../../../i18n/dates';
import { space } from '../../../theme/tokens';
import { ChipButton } from '../../firm/components/FirmParts';
import { uploadLine } from '../../portal/model/uploadLine';
import type { ChecklistUpload } from '../../portal/components/RequestChecklist';
import {
  REJECT_CODES,
  canAsk,
  canDefer,
  canReopen,
  canUpload,
  problemKey,
  stateOf,
  type ReturnLine,
  type ReturnRequest,
} from '../model/returnDocuments';
import { AskForm, DontHaveForm, LaterForm, type Panel } from './LineForms';

export interface LineMoves {
  busy: boolean;
  error: string | undefined;
  onDontHave: (note: string) => void;
  onLater: (until: string) => void;
  onReopen: () => void;
  onAsk: (body: string) => void;
}

/** Why the line is needed, where to get it, from when it exists, her own note and the firm's reason for a refusal. */
function LineFacts({ line }: Readonly<{ line: ReturnLine }>) {
  const colors = useColors();
  const copyOf = useCopy();
  const { lang } = useI18n();
  const state = stateOf(line);
  const why = localText(line.why, lang);
  const where = localText(line.where, lang);
  const reason = line.rejectReason;
  const code = reason && REJECT_CODES.includes(reason.code) ? reason.code : 'other';
  return (
    <View style={{ gap: 2 }}>
      {why ? <Text variant="caption">{copyOf('portal.rd.why', { text: why })}</Text> : null}
      {where ? <Text variant="caption">{copyOf('portal.rd.where', { text: where })}</Text> : null}
      {line.availableFrom && state !== 'not_available_yet' ? (
        <Text variant="caption" color={colors.textSecondary}>
          {copyOf('portal.rd.from', { date: formatDate(line.availableFrom, lang) })}
        </Text>
      ) : null}
      {state === 'not_available_yet' && line.availableFrom ? (
        <Text testID={`rd-until-text-${line.id}`}>
          {copyOf('portal.rd.until', { date: formatDate(line.availableFrom, lang) })}
        </Text>
      ) : null}
      {state === 'dont_have' && line.stateNote ? (
        <Text testID={`rd-yournote-${line.id}`}>
          {copyOf('portal.rd.yourNote', { note: line.stateNote })}
        </Text>
      ) : null}
      {state === 'rejected' ? (
        <Text testID={`rd-rejected-${line.id}`} color={colors.error} accessibilityRole="alert">
          {copyOf('portal.rd.rejected', {
            reason: copyOf(`portal.rd.reject.${code}`),
            note: reason?.note ? ` ${reason.note}` : '',
          })}
        </Text>
      ) : null}
    </View>
  );
}

function UploadButtons({
  requestId,
  line,
  upload,
}: Readonly<{ requestId: string; line: ReturnLine; upload: ChecklistUpload }>) {
  const copyOf = useCopy();
  const busy = upload.states[line.id] === 'uploading';
  return (
    <>
      {upload.canCamera ? (
        <ChipButton
          testID={`camera-${line.id}`}
          label={copyOf('portal.upload.camera')}
          disabled={busy}
          onPress={() => {
            upload.onCamera(requestId, line.id);
          }}
        />
      ) : null}
      {upload.canFile ? (
        <ChipButton
          testID={`file-${line.id}`}
          label={copyOf('portal.upload.file')}
          disabled={busy}
          onPress={() => {
            upload.onFile(requestId, line.id);
          }}
        />
      ) : null}
    </>
  );
}

/** The buttons of a line by its state, and the open form below them. */
function LineActions({
  request,
  line,
  upload,
  moves,
}: Readonly<{
  request: ReturnRequest;
  line: ReturnLine;
  upload: ChecklistUpload;
  moves: LineMoves;
}>) {
  const copyOf = useCopy();
  const [panel, setPanel] = useState<Panel | null>(null);
  const state = stateOf(line);
  return (
    <View style={{ gap: space.sm }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
        {canUpload(state) ? (
          <UploadButtons requestId={request.id} line={line} upload={upload} />
        ) : null}
        {canDefer(state) ? (
          <>
            <ChipButton
              testID={`rd-dont-${line.id}`}
              label={copyOf('portal.rd.dont')}
              onPress={() => {
                setPanel('dont');
              }}
            />
            <ChipButton
              testID={`rd-later-${line.id}`}
              label={copyOf('portal.rd.later')}
              onPress={() => {
                setPanel('later');
              }}
            />
          </>
        ) : null}
        {canReopen(state) ? (
          <ChipButton
            testID={`rd-reopen-${line.id}`}
            label={copyOf('portal.rd.reopen')}
            disabled={moves.busy}
            onPress={moves.onReopen}
          />
        ) : null}
        {canAsk(state) ? (
          <ChipButton
            testID={`rd-ask-${line.id}`}
            label={copyOf('portal.rd.ask')}
            onPress={() => {
              setPanel('ask');
            }}
          />
        ) : null}
      </View>
      {panel === 'dont' ? (
        <DontHaveForm
          lineId={line.id}
          busy={moves.busy}
          onCancel={() => {
            setPanel(null);
          }}
          onSend={moves.onDontHave}
        />
      ) : null}
      {panel === 'later' ? (
        <LaterForm
          lineId={line.id}
          busy={moves.busy}
          onCancel={() => {
            setPanel(null);
          }}
          onSend={moves.onLater}
        />
      ) : null}
      {panel === 'ask' ? (
        <AskForm
          lineId={line.id}
          busy={moves.busy}
          onCancel={() => {
            setPanel(null);
          }}
          onSend={moves.onAsk}
        />
      ) : null}
    </View>
  );
}

/** One line of the return's list: title, state, the facts, the upload state, her moves and the last refusal. */
export function ReturnLineRow({
  request,
  line,
  upload,
  moves,
}: Readonly<{
  request: ReturnRequest;
  line: ReturnLine;
  upload: ChecklistUpload;
  moves: LineMoves;
}>) {
  const colors = useColors();
  const copyOf = useCopy();
  const { errorText } = useI18n();
  const state = stateOf(line);
  const uploadState = upload.states[line.id];
  const title = line.required
    ? line.title
    : `${line.title} (${copyOf('portal.checklist.optional')})`;
  return (
    <View style={{ gap: space.xs }} testID={`rd-line-${line.id}`}>
      <Text variant="answer">{title}</Text>
      <Text
        testID={`rd-state-${line.id}`}
        color={state === 'accepted' ? colors.success : colors.textSecondary}
      >
        {copyOf(`portal.rd.state.${state}`)}
      </Text>
      <LineFacts line={line} />
      {uploadState && uploadState !== 'done' ? (
        <Text
          testID={`upload-${uploadState}-${line.id}`}
          color={uploadState === 'uploading' ? colors.text : colors.error}
          accessibilityRole={uploadState === 'uploading' ? 'text' : 'alert'}
        >
          {uploadLine(uploadState, upload.reasons?.[line.id], { copy: copyOf, error: errorText })}
        </Text>
      ) : null}
      {moves.error ? (
        <Text testID={`rd-error-${line.id}`} color={colors.error} accessibilityRole="alert">
          {copyOf(problemKey(moves.error))}
        </Text>
      ) : null}
      <LineActions request={request} line={line} upload={upload} moves={moves} />
    </View>
  );
}
