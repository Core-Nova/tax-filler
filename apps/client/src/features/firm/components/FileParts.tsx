import type { RecordAction, RecordEnvelope } from '@taxfiller/api-types';
import type { Dispatch, ReactNode, SetStateAction } from 'react';
import { View } from 'react-native';
import { Card, LinkButton, Text } from '../../../components/ui';
import { useColors } from '../../../providers';
import { space } from '../../../theme/tokens';
import { useCopy } from '../hooks/useCopy';
import type { CallNotice } from '../hooks/useRecordCalls';
import { plainMoves } from '../hooks/useRecordCalls';
import { ChipButton, PartialNote } from './FirmParts';

/** A titled card of a firm screen; `partial` shows "try again" in place of the body when its list failed. */
export function Section({
  id,
  title,
  note,
  failed,
  onRetry,
  children,
}: {
  id: string;
  title: string;
  note?: string | undefined;
  failed?: boolean;
  onRetry?: () => void;
  children: ReactNode;
}) {
  const colors = useColors();
  return (
    <Card>
      <View style={{ gap: space.sm }} testID={id}>
        <Text variant="answer" accessibilityRole="header" aria-level={2}>
          {title}
        </Text>
        {note ? (
          <Text variant="caption" color={colors.textSecondary}>
            {note}
          </Text>
        ) : null}
        {failed && onRetry ? <PartialNote name={id} onRetry={onRetry} /> : children}
      </View>
    </Card>
  );
}

/** The refusal of the last write, with "Reload" when the record changed under the person. */
export function CallNoticeLine({
  notice,
  onReload,
  testID = 'call-notice',
}: {
  notice: CallNotice;
  onReload?: () => void;
  testID?: string;
}) {
  const copyOf = useCopy();
  const colors = useColors();
  if (!notice) return null;
  return (
    <View style={{ gap: space.xs }} accessibilityRole="alert" testID={testID}>
      <Text color={colors.error}>{copyOf(notice.key)}</Text>
      {notice.reload && onReload ? (
        <LinkButton
          align="flex-start"
          testID={`${testID}-reload`}
          label={copyOf('firm.reload')}
          onPress={onReload}
        />
      ) : null}
    </View>
  );
}

export interface Choice {
  value: string;
  label: string;
}

/** One choice of several as a row of chips; `allowNone` adds a first chip that clears the choice. */
export function ChoiceRow({
  id,
  choices,
  value,
  onChange,
  none,
}: {
  id: string;
  choices: Choice[];
  value: string;
  onChange: (value: string) => void;
  /** The label of a chip that clears the choice. */
  none?: string;
}) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
      {none ? (
        <ChipButton
          testID={`${id}-none`}
          label={none}
          selected={value === ''}
          onPress={() => onChange('')}
        />
      ) : null}
      {choices.map((choice) => (
        <ChipButton
          key={choice.value}
          testID={`${id}-${choice.value}`}
          label={choice.label}
          selected={value === choice.value}
          onPress={() => onChange(choice.value)}
        />
      ))}
    </View>
  );
}

/** Several choices as chips that switch on and off. */
export function MultiChoiceRow({
  id,
  choices,
  values,
  onToggle,
}: {
  id: string;
  choices: Choice[];
  values: string[];
  onToggle: (value: string) => void;
}) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
      {choices.map((choice) => (
        <ChipButton
          key={choice.value}
          testID={`${id}-${choice.value}`}
          label={choice.label}
          selected={values.includes(choice.value)}
          onPress={() => onToggle(choice.value)}
        />
      ))}
    </View>
  );
}

/** A small caption above a group of controls. */
export function Caption({ text }: { text: string }) {
  const colors = useColors();
  return (
    <Text variant="label" color={colors.textSecondary}>
      {text}
    </Text>
  );
}

/**
 * The server's moves of a record that need no input as buttons on its row; the server lists only what this member may
 * do now, so a record without moves shows none.
 */
export function MoveButtons({
  record,
  label,
  busy,
  onMove,
}: {
  record: RecordEnvelope;
  label: (action: RecordAction) => string;
  busy: boolean;
  onMove: (record: RecordEnvelope, action: RecordAction) => void;
}) {
  const moves = plainMoves(record);
  if (moves.length === 0) return null;
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
      {moves.map((action) => (
        <ChipButton
          key={action.key}
          testID={`move-${record.id}-${action.key}`}
          label={label(action)}
          disabled={busy}
          onPress={() => onMove(record, action)}
        />
      ))}
    </View>
  );
}

/** A form's `set(patch)`: merges a partial change into the state of the form. */
export function patchOf<T>(setForm: Dispatch<SetStateAction<T>>) {
  return (patch: Partial<T>) => setForm((current) => ({ ...current, ...patch }));
}
