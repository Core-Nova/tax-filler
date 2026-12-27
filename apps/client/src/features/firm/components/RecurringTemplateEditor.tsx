import { useState } from 'react';
import { View } from 'react-native';
import { Field, PrimaryButton, SecondaryButton, Text } from '../../../components/ui';
import { useColors } from '../../../providers';
import { space } from '../../../theme/tokens';
import { useCopy } from '../../../i18n/useCopy';
import {
  type RecurrenceKey,
  type RuleChoice,
  type TemplateForm,
  type TemplateProblem,
  recurrenceChoices,
  templateBody,
  templateProblem,
} from '../model/recurring';
import { isOnDemand } from '../model/serviceCatalogue';
import { Caption, ChoiceRow, patchOf } from './FileParts';

const SOURCES = ['rule', 'days'] as const;

/** The `error` prop of a field when the form's first problem is that field. */
function errorOf(
  problem: string | null,
  field: string,
  copyOf: (key: string) => string,
): { error?: string } {
  return problem === field ? { error: copyOf(`firm.rec.problem.${field}`) } : {};
}

/** The checklist steps and tasks each job gets, one per line. */
function WorkFields({
  form,
  problem,
  set,
}: Readonly<{
  form: TemplateForm;
  problem: TemplateProblem | null;
  set: (patch: Partial<TemplateForm>) => void;
}>) {
  const copyOf = useCopy();
  return (
    <>
      <Field
        testID="rec-checklist"
        label={copyOf('firm.rec.checklist')}
        multiline
        value={form.checklist}
        onChangeText={(checklist) => {
          set({ checklist });
        }}
        {...errorOf(problem, 'checklist', copyOf)}
      />
      <Field
        testID="rec-tasks"
        label={copyOf('firm.rec.tasks')}
        multiline
        value={form.tasks}
        onChangeText={(tasks) => {
          set({ tasks });
        }}
        {...errorOf(problem, 'tasks', copyOf)}
      />
    </>
  );
}

/**
 * The form of a job template (AF08): name, service, how often, where the due date comes from (a deadline of the
 * compliance calendar of the rule pack, listed from the pack itself, or the firm's own days after the period), how far
 * ahead jobs are made, checklist steps and tasks. The first missing field is named under it; the server checks again.
 */
export function RecurringTemplateEditor({
  initial,
  rulesFor,
  busy,
  onSave,
  onCancel,
}: {
  initial: TemplateForm;
  /** The calendar's deadlines whose period fits a recurrence. */
  rulesFor: (recurrence: RecurrenceKey) => RuleChoice[];
  busy: boolean;
  onSave: (body: Record<string, unknown>) => void;
  onCancel: () => void;
}) {
  const copyOf = useCopy();
  const colors = useColors();
  const [form, setForm] = useState<TemplateForm>(initial);
  const [shown, setShown] = useState(false);
  const set = patchOf(setForm);
  const problem = shown ? templateProblem(form) : null;
  const rules = rulesFor(form.recurrence);
  return (
    <View style={{ gap: space.sm }} testID="rec-editor">
      <Field
        testID="rec-name"
        label={copyOf('firm.rec.name')}
        value={form.name}
        onChangeText={(name) => set({ name })}
        {...errorOf(problem, 'name', copyOf)}
      />
      <Field
        testID="rec-service"
        label={copyOf('firm.rec.service')}
        hint={copyOf('firm.rec.serviceHint')}
        autoCapitalize="none"
        value={form.serviceKey}
        onChangeText={(serviceKey) => set({ serviceKey })}
        {...errorOf(problem, 'serviceKey', copyOf)}
      />
      <Caption text={copyOf('firm.rec.recurrence')} />
      <ChoiceRow
        id="rec-recurrence"
        choices={recurrenceChoices(initial.recurrence).map((r) => ({
          value: r,
          label: copyOf(`firm.rec.recurrence.${r}`),
        }))}
        value={form.recurrence}
        onChange={(v) => set({ recurrence: v as RecurrenceKey, dueRule: '' })}
      />
      <Caption text={copyOf('firm.rec.dueFrom')} />
      <ChoiceRow
        id="rec-source"
        choices={SOURCES.map((s) => ({ value: s, label: copyOf(`firm.rec.dueFrom.${s}`) }))}
        value={form.dueSource}
        onChange={(v) => set({ dueSource: v as TemplateForm['dueSource'] })}
      />
      {form.dueSource === 'rule' ? (
        <View style={{ gap: space.sm }}>
          <Caption text={copyOf('firm.rec.rule')} />
          {rules.length === 0 ? (
            <Text variant="caption" color={colors.textSecondary} testID="rec-no-rules">
              {copyOf('firm.rec.noRules')}
            </Text>
          ) : null}
          <ChoiceRow
            id="rec-rule"
            choices={rules}
            value={form.dueRule}
            onChange={(dueRule) => set({ dueRule })}
          />
          {problem === 'dueRule' ? (
            <Text variant="caption" color={colors.error} accessibilityRole="alert">
              {copyOf('firm.rec.problem.dueRule')}
            </Text>
          ) : null}
        </View>
      ) : (
        <Field
          testID="rec-days"
          label={copyOf('firm.rec.days')}
          keyboardType="number-pad"
          value={form.dueDays}
          onChangeText={(dueDays) => set({ dueDays })}
          {...errorOf(problem, 'dueDays', copyOf)}
        />
      )}
      {isOnDemand(form.recurrence) ? null : (
        <Field
          testID="rec-lead"
          label={copyOf('firm.rec.lead')}
          keyboardType="number-pad"
          value={form.leadDays}
          onChangeText={(leadDays) => set({ leadDays })}
          {...errorOf(problem, 'leadDays', copyOf)}
        />
      )}
      <WorkFields form={form} problem={problem} set={set} />
      <PrimaryButton
        testID="rec-save"
        label={copyOf('firm.rec.save')}
        disabled={busy}
        onPress={() => {
          setShown(true);
          if (templateProblem(form) === null) onSave(templateBody(form));
        }}
      />
      <SecondaryButton testID="rec-cancel" label={copyOf('firm.rec.cancel')} onPress={onCancel} />
    </View>
  );
}
