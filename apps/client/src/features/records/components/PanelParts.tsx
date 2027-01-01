import type { HistoryLine, RecordEnvelope } from '@taxfiller/api-types';
import { View } from 'react-native';
import { Area, DangerButton } from '../../../components/buttons';
import { ConfirmDialog } from '../../../components/ConfirmDialog';
import { isDestructiveAction, needsReason } from '../../../components/destructive';
import { Field, LinkButton, PrimaryButton, SecondaryButton, Text } from '../../../components/ui';
import type { Language } from '../../../i18n/messages';
import { useColors } from '../../../providers';
import { radius, space } from '../../../theme/tokens';
import { formatWhen } from '../../account';
import type { ActionButton } from '../model/actions';
import { copy, copyOrUndefined } from '../../../i18n/copy';
import { lockText } from '../model/lock';
import { toneColor } from '../model/tone';
import type { FieldSpec } from '../model/types';
import '../../../i18n/recordCatalog';

/** The status as a small pill: the server's label, or the key when it sent none. */
export function StatusChip({ status }: { status: RecordEnvelope['status'] }) {
  const colors = useColors();
  const tone = toneColor(status.tone, colors);
  return (
    <View
      testID="record-status"
      style={{
        alignSelf: 'flex-start',
        paddingHorizontal: space.md,
        paddingVertical: space.xs,
        borderRadius: radius.pill,
        borderWidth: 1.5,
        borderColor: tone.fg,
        backgroundColor: tone.bg,
      }}
    >
      <Text variant="label" color={tone.fg}>
        {status.label ?? status.key}
      </Text>
    </View>
  );
}

/** Says why the record cannot change; shown instead of the Edit button. */
export function LockBanner({
  lock,
  language,
}: {
  lock: NonNullable<RecordEnvelope['lock']>;
  language: Language;
}) {
  const colors = useColors();
  return (
    <View
      testID="record-lock"
      accessibilityRole="alert"
      style={{
        padding: space.md,
        borderRadius: radius.input,
        backgroundColor: colors.goodNewsTint,
        gap: 2,
      }}
    >
      <Text>{copy(language, lockText(lock))}</Text>
      {lock.since ? (
        <Text variant="caption" color={colors.textSecondary}>
          {formatWhen(lock.since, language)}
        </Text>
      ) : null}
    </View>
  );
}

/**
 * The footer of a record (AF48): Edit and the server's actions. The first allowed move (a transition) is the one
 * primary, the next step; Edit and the other actions are secondary; a destructive action is red and opens its confirm
 * step. `onStart` opens the input or confirmation step.
 */
export function ActionBar({
  buttons,
  canEdit,
  language,
  onEdit,
  onStart,
}: {
  buttons: ActionButton[];
  canEdit: boolean;
  language: Language;
  onEdit: () => void;
  onStart: (button: ActionButton) => void;
}) {
  const next = nextStep(buttons);
  return (
    <Area name="record-footer" testID="record-actions">
      <View style={{ gap: space.sm }}>
        {canEdit ? (
          <SecondaryButton
            testID="record-edit-button"
            label={copy(language, 'record.edit')}
            onPress={onEdit}
          />
        ) : null}
        {buttons.map((b) => (
          <ActionTrigger
            key={b.key}
            button={b}
            primary={b === next}
            language={language}
            onStart={onStart}
          />
        ))}
      </View>
    </Area>
  );
}

/** The one next step of a record: its first transition that is not destructive; none when there is none. */
export function nextStep(buttons: ActionButton[]): ActionButton | undefined {
  return buttons.find((b) => b.kind === 'transition' && !isDestructiveAction(b));
}

function ActionTrigger({
  button,
  primary,
  language,
  onStart,
}: {
  button: ActionButton;
  primary: boolean;
  language: Language;
  onStart: (button: ActionButton) => void;
}) {
  const label = button.label ?? copyOrUndefined(language, button.labelKey) ?? button.key;
  const props = { testID: `action-${button.key}`, label, onPress: () => onStart(button) };
  if (isDestructiveAction(button)) return <DangerButton {...props} />;
  return primary ? <PrimaryButton {...props} /> : <SecondaryButton {...props} />;
}

/** Collects what an action asks for (a comment, a number) and confirms it; a destructive one asks in the confirm step. */
export function ActionForm({
  button,
  inputs,
  busy,
  language,
  onInput,
  onRun,
  onCancel,
}: {
  button: ActionButton;
  inputs: Record<string, string>;
  busy: boolean;
  language: Language;
  onInput: (name: string, text: string) => void;
  onRun: () => void;
  onCancel: () => void;
}) {
  const label = button.label ?? copyOrUndefined(language, button.labelKey) ?? button.key;
  const names = inputNames(button);
  const missing = names.some((name) => !(inputs[name] ?? '').trim());
  const fields = names.map((name) => (
    <Field
      key={name}
      testID={`input-${name}`}
      label={copyOrUndefined(language, `record.input.${name}`) ?? name}
      value={inputs[name] ?? ''}
      onChangeText={(text) => onInput(name, text)}
      multiline={name === 'comment'}
    />
  ));
  /** An action with its own confirm sentence (`record.confirm.<key>`) is asked first, whatever its kind. */
  const sentence = copyOrUndefined(language, `record.confirm.${button.key}`);
  if (isDestructiveAction(button) || sentence) {
    return (
      <ConfirmDialog
        testID="record-action-form"
        confirmTestID="action-confirm"
        cancelTestID="action-cancel"
        title={label}
        message={sentence ?? copy(language, 'record.confirm.body')}
        confirmLabel={label}
        busy={busy}
        disabled={missing}
        onConfirm={onRun}
        onCancel={onCancel}
      >
        {fields}
      </ConfirmDialog>
    );
  }
  return (
    <View style={{ gap: space.md }} testID="record-action-form">
      <Text variant="label" accessibilityRole="header" aria-level={3}>
        {label}
      </Text>
      {fields}
      <PrimaryButton
        testID="action-confirm"
        label={label}
        loading={busy}
        disabled={missing}
        onPress={onRun}
      />
      <LinkButton
        testID="action-cancel"
        label={copy(language, 'record.cancel')}
        onPress={onCancel}
      />
    </View>
  );
}

/** What the action asks for: the server's inputs, and a reason for a write-off whatever the server lists. */
export function inputNames(button: ActionButton): string[] {
  if (needsReason(button) && !button.input.includes('reason')) return [...button.input, 'reason'];
  return button.input;
}

function fieldName(fields: FieldSpec[], key: string, language: Language): string {
  return fields.find((f) => f.key === key)?.label[language] ?? key;
}

function historyHeadline(line: HistoryLine, language: Language): string {
  const who = line.actorId === 'system' ? copy(language, 'record.history.system') : line.actorId;
  const kind = copy(language, `record.history.kind.${line.kind}`);
  return `${kind} · ${who} · ${formatWhen(line.at, language)}`;
}

/** The service's own notes are codes with copy; anything else is what a person typed. */
function noteText(note: string, language: Language): string {
  return copyOrUndefined(language, `record.history.note.${note}`) ?? note;
}

/** Newest first: what happened, who did it, when, the status move and the names of changed fields. */
export function HistoryList({
  history,
  fields,
  language,
}: {
  history: HistoryLine[];
  fields: FieldSpec[];
  language: Language;
}) {
  const colors = useColors();
  const lines = [...history].sort((a, b) => b.at.localeCompare(a.at));
  return (
    <View style={{ gap: space.md }} testID="record-history">
      <Text variant="label" color={colors.textSecondary} accessibilityRole="header" aria-level={3}>
        {copy(language, 'record.history.title')}
      </Text>
      {lines.length === 0 ? <Text>{copy(language, 'record.history.empty')}</Text> : null}
      {lines.map((line, i) => (
        <View key={`${line.at}-${i}`} style={{ gap: 2 }} testID="history-line">
          <Text variant="label">{historyHeadline(line, language)}</Text>
          {line.from || line.to ? <Text>{`${line.from ?? ''} → ${line.to ?? ''}`}</Text> : null}
          {line.changes?.length ? (
            <Text color={colors.textSecondary}>
              {copy(language, 'record.history.changes', {
                fields: line.changes.map((key) => fieldName(fields, key, language)).join(', '),
              })}
            </Text>
          ) : null}
          {line.note ? (
            <Text color={colors.textSecondary}>{noteText(line.note, language)}</Text>
          ) : null}
        </View>
      ))}
    </View>
  );
}
