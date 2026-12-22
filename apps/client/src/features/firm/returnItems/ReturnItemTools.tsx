import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { View } from 'react-native';
import { Field, Text } from '../../../components/ui';
import { errorCodeOf } from '../../../api/query/apiError';
import { queryKeys } from '../../../api/query/keys';
import { useApiMutation } from '../../../api/query/useApiMutation';
import { formatDate } from '../../../i18n/dates';
import { useCopy } from '../../../i18n/useCopy';
import { useAuth, useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import { useFlag } from '../../flags/useFlag';
import { ChipButton } from '../components/FirmParts';
import { useFirm } from '../hooks/FirmProvider';
import type { LineView, RequestView } from '../model/jobRequests';
import { can } from '../model/more';
import { type ItemAction, REJECT_CODES, type RejectCode, itemAction } from './returnItemsApi';

const CONFLICTS = ['record_changed', 'transition_not_allowed', 'precondition_failed'];

/** What she told the firm about a line: her note, the day it exists from, and why a file was sent back. */
function Answer({ line }: Readonly<{ line: LineView }>) {
  const colors = useColors();
  const { lang } = useI18n();
  const copyOf = useCopy();
  const parts: string[] = [];
  if (line.stateNote) parts.push(copyOf('firm.ri.note', { note: line.stateNote }));
  if (line.state === 'not_available_yet' && line.availableFrom)
    parts.push(copyOf('firm.ri.later', { date: formatDate(line.availableFrom, lang) }));
  if (line.rejectReason) {
    parts.push(copyOf(`firm.ri.reason.${line.rejectReason.code}`));
    if (line.rejectReason.note) parts.push(line.rejectReason.note);
  }
  return (
    <View testID={`ri-answer-${line.id}`} style={{ gap: 2 }}>
      {line.state ? (
        <Text variant="caption" color={colors.textSecondary} testID={`ri-state-${line.id}`}>
          {copyOf(`firm.ri.state.${line.state}`)}
        </Text>
      ) : null}
      {parts.map((part) => (
        <Text key={part} variant="caption" color={colors.textSecondary}>
          {part}
        </Text>
      ))}
    </View>
  );
}

/** The reason form: a code is required, the note is not. */
function RejectForm({
  line,
  busy,
  onSend,
}: Readonly<{
  line: LineView;
  busy: boolean;
  onSend: (code: RejectCode, note: string) => void;
}>) {
  const copyOf = useCopy();
  const [code, setCode] = useState<RejectCode | null>(null);
  const [note, setNote] = useState('');
  const [missing, setMissing] = useState(false);
  return (
    <View style={{ gap: space.sm }} testID={`ri-reject-form-${line.id}`}>
      <View
        accessibilityRole="radiogroup"
        accessibilityLabel={copyOf('firm.ri.reasonLabel')}
        style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}
      >
        {REJECT_CODES.map((c) => (
          <ChipButton
            key={c}
            testID={`ri-code-${line.id}-${c}`}
            label={copyOf(`firm.ri.reason.${c}`)}
            selected={code === c}
            onPress={() => {
              setCode(c);
              setMissing(false);
            }}
          />
        ))}
      </View>
      <Field
        testID={`ri-note-${line.id}`}
        label={copyOf('firm.ri.noteLabel')}
        value={note}
        maxLength={500}
        onChangeText={setNote}
      />
      {missing ? (
        <Text testID={`ri-need-reason-${line.id}`} accessibilityRole="alert">
          {copyOf('firm.ri.needReason')}
        </Text>
      ) : null}
      <ChipButton
        testID={`ri-send-${line.id}`}
        label={copyOf('firm.ri.rejectSend')}
        disabled={busy}
        onPress={() => {
          if (code) onSend(code, note.trim());
          else setMissing(true);
        }}
      />
    </View>
  );
}

/** The buttons that fit the line's state: a sent file is accepted or sent back, an answered line opens again. */
function Buttons({
  line,
  busy,
  onAct,
  onReject,
}: Readonly<{
  line: LineView;
  busy: boolean;
  onAct: (action: ItemAction) => void;
  onReject: () => void;
}>) {
  const copyOf = useCopy();
  const state = line.state ?? '';
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
      {state === 'sent' ? (
        <ChipButton
          testID={`ri-accept-${line.id}`}
          label={copyOf('firm.ri.accept')}
          disabled={busy}
          onPress={() => {
            onAct('accept');
          }}
        />
      ) : null}
      {state === 'sent' || state === 'accepted' ? (
        <ChipButton
          testID={`ri-reject-${line.id}`}
          label={copyOf('firm.ri.reject')}
          disabled={busy}
          onPress={onReject}
        />
      ) : null}
      {state === 'dont_have' || state === 'not_available_yet' ? (
        <ChipButton
          testID={`ri-reopen-${line.id}`}
          label={copyOf('firm.ri.reopen')}
          disabled={busy}
          onPress={() => {
            onAct('reopen');
          }}
        />
      ) : null}
    </View>
  );
}

function Tools({
  request,
  line,
  clientId,
}: Readonly<{ request: RequestView; line: LineView; clientId: string }>) {
  const { api } = useAuth();
  const { me } = useFirm();
  const copyOf = useCopy();
  const client = useQueryClient();
  const [rejecting, setRejecting] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const mutation = useApiMutation({
    mutationFn: (v: { action: ItemAction; code?: RejectCode; note?: string }) =>
      itemAction(
        api,
        { requestId: request.id, itemId: line.id, version: request.version },
        v.action,
        v.code ? { code: v.code, ...(v.note ? { note: v.note } : {}) } : undefined,
      ),
    invalidates: [queryKeys.jobRequests.ofClient(clientId)],
    onSuccess: () => {
      setRejecting(false);
      setProblem(null);
    },
    onError: (e) => {
      const code = errorCodeOf(e) || 'generic';
      const conflict = CONFLICTS.includes(code);
      setProblem(conflict ? 'firm.ri.conflict' : 'firm.ri.error.generic');
      if (conflict) {
        void client.invalidateQueries({ queryKey: queryKeys.jobRequests.ofClient(clientId) });
      }
    },
  });
  const writable = can(me, 'job.write');
  return (
    <View style={{ gap: space.xs }} testID={`ri-${line.id}`}>
      <Answer line={line} />
      {writable ? (
        <Buttons
          line={line}
          busy={mutation.isPending}
          onAct={(action) => {
            mutation.mutate({ action });
          }}
          onReject={() => {
            setRejecting(true);
          }}
        />
      ) : null}
      {writable && rejecting ? (
        <RejectForm
          line={line}
          busy={mutation.isPending}
          onSend={(code, note) => {
            mutation.mutate({ action: 'reject', code, note });
          }}
        />
      ) : null}
      {problem ? (
        <Text testID={`ri-problem-${line.id}`} accessibilityRole="alert">
          {copyOf(problem)}
        </Text>
      ) : null}
    </View>
  );
}

/**
 * Under a line of a request (AF58, flag `portal.return_documents`): her answer, and accept, send back with a reason or
 * open again for a member with `job.write`. A 409 (the request changed meanwhile) reads the list again and says so.
 */
export function ReturnItemTools(
  props: Readonly<{ request: RequestView; line: LineView; clientId: string }>,
) {
  const on = useFlag('portal.return_documents');
  if (!on || !props.line.state) return null;
  return <Tools {...props} />;
}
