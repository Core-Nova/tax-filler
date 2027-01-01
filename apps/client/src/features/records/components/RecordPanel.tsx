import type { HistoryLine, RecordAction, RecordEnvelope } from '@taxfiller/api-types';
import { View } from 'react-native';
import { Card, LinkButton, PrimaryButton, SecondaryButton, Text } from '../../../components/ui';
import { Announcement } from '../../../components/announcer';
import type { Language } from '../../../i18n/messages';
import { useColors } from '../../../providers';
import { space } from '../../../theme/tokens';
import { useRecordPanel } from '../hooks/useRecordPanel';
import { actionButtons, canEdit } from '../model/actions';
import { conflictMessage } from '../model/conflict';
import { copy } from '../../../i18n/copy';
import { diff, fromDraft } from '../model/diff';
import { fieldRows } from '../model/fields';
import type { FieldSpec, Outcome, Patch } from '../model/types';
import { ChangeReview, EditForm, FieldList } from './FieldParts';
import { ActionBar, ActionForm, HistoryList, LockBanner, StatusChip } from './PanelParts';
import '../../../i18n/recordCatalog';

export interface RecordPanelProps {
  record: RecordEnvelope;
  fields: FieldSpec[];
  history?: HistoryLine[];
  /** Saves a merge patch of the changed fields with the version the person saw. */
  onSave: (patch: Patch, version: number) => Promise<Outcome>;
  /** Runs a transition, command or delete with what the action asked for. */
  onAction: (
    action: RecordAction,
    input: Record<string, string>,
    version: number,
  ) => Promise<Outcome>;
  /** Asks the caller to fetch the record again (offered after `record_changed`). */
  onReload?: () => void;
  language: Language;
  /** Action keys the caller shows itself (job review moves): the panel leaves their buttons out. */
  hideActions?: readonly string[];
}

/** The record panel of the firm workspace: status, fields, edit with a check step, actions, lock and history. */
export function RecordPanel(props: RecordPanelProps) {
  const { record, fields, history, onReload, language, hideActions = [] } = props;
  const colors = useColors();
  const panel = useRecordPanel(record, fields, props);
  const message = panel.problem ? conflictMessage(panel.problem) : null;
  const locked = record.lock !== null;
  const after = fromDraft(record.data, panel.draft, fields);
  const changed = diff(record.data, after);

  return (
    <Card>
      <View style={{ gap: space.lg }} testID="record-panel">
        <StatusChip status={record.status} />
        {record.lock ? <LockBanner lock={record.lock} language={language} /> : null}
        {panel.mode === 'edit' ? (
          <EditForm
            fields={fields}
            draft={panel.draft}
            invalid={panel.invalid}
            language={language}
            onChange={panel.setField}
          />
        ) : null}
        {panel.mode === 'review' ? (
          <ChangeReview
            before={record.data}
            after={after}
            changed={changed}
            fields={fields}
            language={language}
          />
        ) : null}
        {panel.mode === 'view' || panel.mode === 'action' ? (
          <FieldList rows={fieldRows(record.data, fields, language)} language={language} />
        ) : null}
        {message ? (
          <View style={{ gap: space.sm }} testID="record-problem" accessibilityRole="alert">
            <Text color={colors.error}>{copy(language, message.key)}</Text>
            {message.reload && onReload ? (
              <SecondaryButton
                testID="record-reload"
                label={copy(language, 'record.reload')}
                onPress={onReload}
              />
            ) : null}
          </View>
        ) : null}
        {panel.done && panel.mode === 'view' ? (
          <>
            <Text color={colors.success} testID="record-done">
              {copy(language, panel.done === 'saved' ? 'record.saved' : 'record.done')}
            </Text>
            <Announcement
              message={copy(language, panel.done === 'saved' ? 'record.saved' : 'record.done')}
            />
          </>
        ) : null}
        {panel.mode === 'view' ? (
          <ActionBar
            buttons={actionButtons(record.actions).filter((b) => !hideActions.includes(b.key))}
            canEdit={!locked && canEdit(record.actions)}
            language={language}
            onEdit={panel.startEdit}
            onStart={panel.startAction}
          />
        ) : null}
        {panel.mode === 'edit' ? (
          <View style={{ gap: space.sm }}>
            <PrimaryButton
              testID="edit-review"
              label={copy(language, 'record.check.review')}
              onPress={panel.review}
            />
            <LinkButton
              testID="edit-cancel"
              label={copy(language, 'record.cancel')}
              onPress={panel.reset}
            />
          </View>
        ) : null}
        {panel.mode === 'review' ? (
          <View style={{ gap: space.sm }}>
            <PrimaryButton
              testID="edit-save"
              label={copy(language, 'record.check.save')}
              loading={panel.busy}
              disabled={changed.length === 0}
              onPress={panel.save}
            />
            <LinkButton
              testID="edit-back"
              label={copy(language, 'record.check.back')}
              onPress={panel.backToEdit}
            />
          </View>
        ) : null}
        {panel.mode === 'action' && panel.pending ? (
          <ActionForm
            button={panel.pending}
            inputs={panel.inputs}
            busy={panel.busy}
            language={language}
            onInput={panel.setInput}
            onRun={panel.runAction}
            onCancel={panel.reset}
          />
        ) : null}
        {history ? <HistoryList history={history} fields={fields} language={language} /> : null}
      </View>
    </Card>
  );
}
