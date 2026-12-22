import { useState } from 'react';
import { View } from 'react-native';
import { Field, PrimaryButton, SecondaryButton, Text } from '../../../components/ui';
import { useCopy } from '../../../i18n/useCopy';
import { useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import {
  PORTAL_RIGHTS,
  RULE_COMMANDS,
  RULE_EVENTS,
  RULE_RECIPIENTS,
  type RuleCommand,
  type RuleForm,
  type RuleProblem,
  ruleProblem,
} from '../model/automations';
import { AUTOMATION_EVENTS, textOf } from '../model/workflowGuide';
import { Caption, ChoiceRow, patchOf } from './FileParts';

type SetRule = (patch: Partial<RuleForm>) => void;

/** The event's words in the member's language; the key itself when the guide has none. */
export function eventText(event: string, lang: string): string {
  const known = AUTOMATION_EVENTS[event];
  return known ? textOf(known.text, lang) : event;
}

const errorOf = (problem: RuleProblem, wanted: RuleProblem, text: string) =>
  problem === wanted ? { error: text } : {};

/** "When": the event, how many days later, and one optional "only if" fact. */
function WhenFields({
  form,
  set,
  problem,
}: Readonly<{
  form: RuleForm;
  set: SetRule;
  problem: RuleProblem;
}>) {
  const copyOf = useCopy();
  const { lang } = useI18n();
  return (
    <>
      <Text variant="label">{copyOf('firm.auto.when')}</Text>
      <ChoiceRow
        id="rule-event"
        choices={RULE_EVENTS.map((e) => ({ value: e, label: eventText(e, lang) }))}
        value={form.event}
        onChange={(event) => {
          set({ event });
        }}
      />
      <Field
        testID="rule-after"
        label={copyOf('firm.auto.afterDays')}
        hint={copyOf('firm.auto.afterDaysHint')}
        value={form.afterDays}
        onChangeText={(afterDays) => {
          set({ afterDays });
        }}
        keyboardType="number-pad"
        {...errorOf(problem, 'afterDays', copyOf('firm.auto.daysInvalid'))}
      />
      <Field
        testID="rule-if-field"
        label={copyOf('firm.auto.ifField')}
        hint={copyOf('firm.auto.ifFieldHint')}
        value={form.conditionField}
        onChangeText={(conditionField) => {
          set({ conditionField });
        }}
        autoCapitalize="none"
        {...errorOf(problem, 'condition', copyOf('firm.auto.conditionInvalid'))}
      />
      <Field
        testID="rule-if-value"
        label={copyOf('firm.auto.ifValue')}
        value={form.conditionValue}
        onChangeText={(conditionValue) => {
          set({ conditionValue });
        }}
        autoCapitalize="none"
      />
      {form.otherConditions.length > 0 ? (
        <Caption
          text={copyOf('firm.auto.moreConditions', { n: String(form.otherConditions.length) })}
        />
      ) : null}
    </>
  );
}

/** The parameters of "notify": a notice key and who gets it (the client's contacts with a portal right). */
function NotifyFields({
  form,
  set,
  problem,
}: Readonly<{
  form: RuleForm;
  set: SetRule;
  problem: RuleProblem;
}>) {
  const copyOf = useCopy();
  return (
    <>
      <Field
        testID="rule-event-key"
        label={copyOf('firm.auto.eventKey')}
        hint={copyOf('firm.auto.eventKeyHint')}
        value={form.eventKey}
        onChangeText={(eventKey) => {
          set({ eventKey });
        }}
        autoCapitalize="none"
        {...errorOf(problem, 'eventKey', copyOf('firm.auto.eventKeyInvalid'))}
      />
      <Caption text={copyOf('firm.auto.recipients')} />
      <ChoiceRow
        id="rule-recipients"
        choices={RULE_RECIPIENTS.map((r) => ({ value: r, label: copyOf(`firm.auto.to.${r}`) }))}
        value={form.recipients}
        onChange={(recipients) => {
          set({ recipients });
        }}
      />
      {form.recipients === 'client_contacts' ? (
        <>
          <Caption text={copyOf('firm.auto.right')} />
          <ChoiceRow
            id="rule-right"
            choices={PORTAL_RIGHTS.map((r) => ({
              value: r,
              label: copyOf(`firm.auto.right.${r}`),
            }))}
            value={form.right}
            onChange={(right) => {
              set({ right });
            }}
          />
        </>
      ) : null}
    </>
  );
}

/** The parameters of "create work from a template": the service and an optional period. */
function TemplateFields({
  form,
  set,
  problem,
}: Readonly<{
  form: RuleForm;
  set: SetRule;
  problem: RuleProblem;
}>) {
  const copyOf = useCopy();
  return (
    <>
      <Field
        testID="rule-service"
        label={copyOf('firm.auto.serviceKey')}
        hint={copyOf('firm.auto.serviceKeyHint')}
        value={form.serviceKey}
        onChangeText={(serviceKey) => {
          set({ serviceKey });
        }}
        autoCapitalize="none"
        {...errorOf(problem, 'serviceKey', copyOf('firm.auto.serviceKeyInvalid'))}
      />
      <Field
        testID="rule-period"
        label={copyOf('firm.auto.period')}
        hint={copyOf('firm.qc.job.periodHint')}
        value={form.period}
        onChangeText={(period) => {
          set({ period });
        }}
        autoCapitalize="characters"
        {...errorOf(problem, 'period', copyOf('firm.qc.job.periodInvalid'))}
      />
    </>
  );
}

/** "Then": the command, its parameters and how often it repeats. */
function ThenFields({
  form,
  set,
  problem,
}: Readonly<{
  form: RuleForm;
  set: SetRule;
  problem: RuleProblem;
}>) {
  const copyOf = useCopy();
  return (
    <>
      <Text variant="label">{copyOf('firm.auto.then')}</Text>
      <ChoiceRow
        id="rule-command"
        choices={RULE_COMMANDS.map((c) => ({ value: c, label: copyOf(`firm.auto.cmd.${c}`) }))}
        value={form.command}
        onChange={(command) => {
          set({ command: command as RuleCommand });
        }}
      />
      {form.command === 'notify.requested' ? (
        <NotifyFields form={form} set={set} problem={problem} />
      ) : (
        <TemplateFields form={form} set={set} problem={problem} />
      )}
      <Field
        testID="rule-repeat"
        label={copyOf('firm.auto.repeat')}
        hint={copyOf('firm.auto.repeatHint')}
        value={form.repeatEveryDays}
        onChangeText={(repeatEveryDays) => {
          set({ repeatEveryDays });
        }}
        keyboardType="number-pad"
        {...errorOf(problem, 'repeat', copyOf('firm.auto.daysInvalid'))}
      />
    </>
  );
}

/**
 * A new rule or an existing one (demo "New automation": When, Then, Review): its name, the event it waits for and the
 * command it issues. The form checks shapes; work-service checks the rule again and its refusal is shown by the list.
 */
export function AutomationRuleForm({
  initial,
  busy,
  isNew,
  onSave,
  onCancel,
}: Readonly<{
  initial: RuleForm;
  busy: boolean;
  isNew: boolean;
  onSave: (form: RuleForm) => void;
  onCancel: () => void;
}>) {
  const copyOf = useCopy();
  const [form, setForm] = useState<RuleForm>(initial);
  const [shown, setShown] = useState(false);
  const set = patchOf(setForm);
  const problem = shown ? ruleProblem(form) : null;
  return (
    <View style={{ gap: space.sm }} testID="rule-form">
      <Text variant="answer" accessibilityRole="header" aria-level={3}>
        {copyOf(isNew ? 'firm.auto.new' : 'firm.auto.edit')}
      </Text>
      <Field
        testID="rule-name"
        label={copyOf('firm.auto.name')}
        value={form.name}
        onChangeText={(name) => {
          set({ name });
        }}
        maxLength={120}
        {...errorOf(problem, 'name', copyOf('firm.auto.nameMissing'))}
      />
      <WhenFields form={form} set={set} problem={problem} />
      <ThenFields form={form} set={set} problem={problem} />
      <Caption text={copyOf('firm.auto.historyNote')} />
      <PrimaryButton
        testID="rule-save"
        label={copyOf(isNew ? 'firm.auto.turnOn' : 'firm.auto.save')}
        loading={busy}
        onPress={() => {
          setShown(true);
          if (!ruleProblem(form)) onSave(form);
        }}
      />
      <SecondaryButton testID="rule-cancel" label={copyOf('firm.auto.cancel')} onPress={onCancel} />
    </View>
  );
}
