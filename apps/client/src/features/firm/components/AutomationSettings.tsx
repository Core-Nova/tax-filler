import type { RecordEnvelope } from '@taxfiller/api-types';
import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { DangerAction } from '../../../components/ConfirmDialog';
import { SecondaryButton, Tap, Text } from '../../../components/ui';
import { useCopy } from '../../../i18n/useCopy';
import { useColors, useI18n } from '../../../providers';
import { radius, size, space, stroke } from '../../../theme/tokens';
import { useLiveRefresh } from '../hooks/FirmLive';
import { useFirm } from '../hooks/FirmProvider';
import { itemsOfLoad, useCalls, useRecordWrites, useRecords } from '../hooks/useRecordCalls';
import {
  EMPTY_RULE,
  type RuleForm,
  type RuleRow,
  formOfRule,
  ruleBody,
  ruleRow,
  toggleOf,
} from '../model/automations';
import { can } from '../model/more';
import { AutomationRuleForm, eventText } from './AutomationRuleForm';
import { CallNoticeLine, Section } from './FileParts';
import { ChipButton } from './FirmParts';
import { writeProblem } from './EngagementsScreen';

type Writes = ReturnType<typeof useRecordWrites>;

/** "When … → then …" of a rule, in the member's language. */
function RuleSentence({ row }: Readonly<{ row: RuleRow }>) {
  const copyOf = useCopy();
  const colors = useColors();
  const { lang } = useI18n();
  const after = row.afterDays
    ? `, ${copyOf('firm.wf.afterDays', { days: String(row.afterDays) })}`
    : '';
  const extra =
    row.conditions.length > 0
      ? `, ${copyOf('firm.auto.onlyIf', { text: row.conditions.join(' · ') })}`
      : '';
  const repeat = row.repeatEveryDays
    ? ` ${copyOf('firm.auto.repeats', { days: String(row.repeatEveryDays) })}`
    : '';
  return (
    <View style={{ gap: 2, flexShrink: 1 }}>
      <Text variant="answer">{row.name}</Text>
      <Text>
        {copyOf('firm.auto.whenLine', { text: `${eventText(row.event, lang)}${after}${extra}` })}
      </Text>
      <Text variant="caption" color={colors.textSecondary}>
        {['→', copyOf(`firm.auto.cmd.${row.command}`)].join(' ') + repeat}
      </Text>
    </View>
  );
}

/** On or off as a switch (state in words and frame, never colour alone); runs the server's pause or resume. */
function RuleSwitch({
  rule,
  row,
  writes,
  busy,
}: Readonly<{
  rule: RecordEnvelope;
  row: RuleRow;
  writes: Writes;
  busy: boolean;
}>) {
  const copyOf = useCopy();
  const colors = useColors();
  const move = toggleOf(rule);
  return (
    <Tap
      testID={`rule-toggle-${rule.id}`}
      accessibilityRole="switch"
      accessibilityLabel={copyOf('firm.auto.switchLabel', { name: row.name })}
      accessibilityState={{ checked: row.on, disabled: busy || !move }}
      aria-checked={row.on}
      disabled={busy || !move}
      onPress={() => move && void writes.move(rule, move)}
      style={{
        minHeight: size.minTapTarget,
        justifyContent: 'center',
        paddingHorizontal: space.md,
        borderRadius: radius.input,
        borderWidth: row.on ? stroke.strong : stroke.regular,
        borderColor: row.on ? colors.brand : colors.outline,
      }}
    >
      <Text variant="label" color={row.on ? colors.brand : colors.textSecondary}>
        {copyOf(row.on ? 'firm.wf.ruleOn' : 'firm.wf.ruleOff')}
      </Text>
    </Tap>
  );
}

function RuleItem({
  rule,
  writes,
  busy,
  onEdit,
}: Readonly<{
  rule: RecordEnvelope;
  writes: Writes;
  busy: boolean;
  onEdit: () => void;
}>) {
  const copyOf = useCopy();
  const row = ruleRow(rule);
  return (
    <View testID={`rule-${rule.id}`} style={{ gap: space.xs }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: space.md }}>
        <RuleSentence row={row} />
        <RuleSwitch rule={rule} row={row} writes={writes} busy={busy} />
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
        <ChipButton
          testID={`rule-edit-${rule.id}`}
          label={copyOf('firm.auto.editShort')}
          disabled={busy}
          onPress={onEdit}
        />
        <DangerAction
          testID={`rule-delete-${rule.id}`}
          label={copyOf('firm.auto.delete')}
          message={copyOf('firm.auto.deleteNote')}
          compact
          busy={busy}
          onConfirm={() => void writes.remove(rule)}
        />
      </View>
    </View>
  );
}

/** The rules with their editor, for a member allowed to manage them. */
function AutomationRules() {
  const copyOf = useCopy();
  const list = useRecords('automations', { limit: 100 });
  useLiveRefresh(list.reload, ['automation']);
  const [editing, setEditing] = useState<RecordEnvelope | 'new' | null>(null);
  const reload = list.reload;
  const done = useCallback(() => {
    setEditing(null);
    reload();
  }, [reload]);
  const calls = useCalls(done, writeProblem);
  const writes = useRecordWrites('automations', calls);
  const save = useCallback(
    (form: RuleForm) =>
      void (editing && editing !== 'new'
        ? writes.edit(editing, ruleBody(form, true))
        : writes.create(ruleBody(form))),
    [editing, writes],
  );
  const items = itemsOfLoad(list.state);
  return (
    <Section
      id="settings-automations"
      title={copyOf('firm.area.settings.automations')}
      note={copyOf('firm.auto.note')}
      failed={list.state.status === 'error'}
      onRetry={list.reload}
    >
      {editing === null ? (
        <View style={{ alignItems: 'flex-start' }}>
          <SecondaryButton
            testID="rule-new"
            label={copyOf('firm.auto.newRule')}
            onPress={() => {
              setEditing('new');
            }}
          />
        </View>
      ) : (
        <AutomationRuleForm
          key={editing === 'new' ? 'new' : `${editing.id}@${String(editing.version)}`}
          initial={editing === 'new' ? EMPTY_RULE : formOfRule(editing)}
          isNew={editing === 'new'}
          busy={calls.busy}
          onSave={save}
          onCancel={() => {
            setEditing(null);
          }}
        />
      )}
      {list.state.status === 'ready' && items.length === 0 ? (
        <Text testID="automations-empty">{copyOf('firm.auto.empty')}</Text>
      ) : null}
      {items.map((rule) => (
        <RuleItem
          key={rule.id}
          rule={rule}
          writes={writes}
          busy={calls.busy}
          onEdit={() => {
            setEditing(rule);
          }}
        />
      ))}
      <CallNoticeLine notice={calls.notice} onReload={list.reload} testID="automations-notice" />
    </Section>
  );
}

/**
 * Settings → Automations (demo "Automations" tab): the firm's rules as "when … → then …", each with an on/off switch,
 * edit and delete, and "New rule". Only for `automation.manage` (nothing is read without it); work-service checks the
 * same permission on every call.
 */
export function AutomationSettings() {
  const copyOf = useCopy();
  const colors = useColors();
  const { me } = useFirm();
  if (can(me, 'automation.manage')) return <AutomationRules />;
  return (
    <Section id="settings-automations" title={copyOf('firm.area.settings.automations')}>
      <Text color={colors.textSecondary} testID="automations-not-allowed">
        {copyOf('firm.auto.notAllowed')}
      </Text>
    </Section>
  );
}
