import { useCallback, useRef, useState } from 'react';
import { View } from 'react-native';
import { newIdempotencyKey } from '../../../../api/retryPolicy';
import { DangerAction } from '../../../../components/ConfirmDialog';
import { Field, LinkButton, PrimaryButton, Text } from '../../../../components/ui';
import { useCopy } from '../../../../i18n/useCopy';
import { useI18n } from '../../../../providers';
import { space } from '../../../../theme/tokens';
import { fire } from '../../accounting/hooks/useCalls';
import { Caption, ChoiceRow, MultiChoiceRow } from '../../components/FileParts';
import { ChipButton } from '../../components/FirmParts';
import { usePayrollApi, usePayrollCalls } from '../hooks/usePayroll';
import {
  type AbsenceDraft,
  type AbsenceProblem,
  absenceBody,
  absenceDraft,
  absenceProblem,
  nextPart,
} from '../model/absenceDraft';
import { nameOf } from '../model/names';
import type { Absence, Contract, ListedPerson, PayrollLayout } from '../model/types';
import { Hint, PayrollNoticeLine } from './PayrollParts';

export interface AbsenceFormProps {
  absence: Absence | null;
  contracts: Contract[];
  people: ListedPerson[];
  layout: PayrollLayout | null;
  /** A write went through; `stay` when the form goes on with the next part of the same absence. */
  onSaved: (stay: boolean) => void;
  onClose: () => void;
}

type FieldsProps = Readonly<{
  draft: AbsenceDraft;
  set: (patch: Partial<AbsenceDraft>) => void;
  problem: AbsenceProblem | null;
}>;

function WhoAndWhat({
  draft,
  set,
  problem,
  contracts,
  people,
  layout,
}: FieldsProps & Readonly<Pick<AbsenceFormProps, 'contracts' | 'people' | 'layout'>>) {
  const copyOf = useCopy();
  const { lang } = useI18n();
  return (
    <>
      <Caption text={copyOf('firm.payroll.absence.who')} />
      <ChoiceRow
        id="payroll-absence-contract"
        choices={contracts.map((c) => ({
          value: c.id,
          label: copyOf('firm.payroll.absence.contract', {
            name: nameOf(people, c.data.personId),
            number: c.data.number,
          }),
        }))}
        value={draft.contractId}
        onChange={(contractId) => {
          set({ contractId });
        }}
      />
      <Caption text={copyOf('firm.payroll.absence.kind')} />
      <ChoiceRow
        id="payroll-absence-kind"
        choices={(layout?.absences ?? []).map((k) => ({ value: k.code, label: k.name[lang] }))}
        value={draft.kind}
        onChange={(kind) => {
          set({ kind });
        }}
      />
      {layout ? null : <Hint>{copyOf('firm.payroll.noLayout')}</Hint>}
      {problem === 'contractId' || problem === 'kind' ? (
        <Text accessibilityRole="alert">{copyOf(`firm.payroll.absence.wrong.${problem}`)}</Text>
      ) : null}
    </>
  );
}

const FLAGS = ['continuation', 'insuredElsewhere'] as const;

function DaysAndPay({ draft, set, problem }: FieldsProps) {
  const copyOf = useCopy();
  return (
    <>
      {(['from', 'to'] as const).map((name) => (
        <Field
          key={name}
          testID={`payroll-absence-${name}`}
          label={copyOf(`firm.payroll.absence.${name}`)}
          hint={copyOf('firm.vat.day.hint')}
          value={draft[name]}
          onChangeText={(value) => {
            set({ [name]: value });
          }}
          {...(problem === name ? { error: copyOf(`firm.payroll.absence.wrong.${name}`) } : {})}
        />
      ))}
      <MultiChoiceRow
        id="payroll-absence-fact"
        choices={FLAGS.map((f) => ({ value: f, label: copyOf(`firm.payroll.absence.${f}`) }))}
        values={FLAGS.filter((f) => draft[f])}
        onToggle={(name) => {
          const flag = FLAGS.find((f) => f === name);
          if (flag) set({ [flag]: !draft[flag] });
        }}
      />
      <Field
        testID="payroll-absence-dailyPay"
        label={copyOf('firm.payroll.absence.dailyPay')}
        hint={copyOf('firm.payroll.absence.dailyPay.hint')}
        value={draft.dailyPay}
        inputMode="decimal"
        onChangeText={(dailyPay) => {
          set({ dailyPay });
        }}
        {...(problem === 'dailyPay' ? { error: copyOf('firm.payroll.wrong.amount') } : {})}
      />
    </>
  );
}

/** Saving, going on with the next part, and deleting of one absence. */
function useAbsence({ absence, onSaved }: Readonly<AbsenceFormProps>) {
  const api = usePayrollApi();
  const calls = usePayrollCalls();
  const { run } = calls;
  const [draft, setDraft] = useState(() => absenceDraft(absence));
  const [problem, setProblem] = useState<AbsenceProblem | null>(null);
  const key = useRef(newIdempotencyKey());
  const set = useCallback((patch: Partial<AbsenceDraft>) => {
    key.current = newIdempotencyKey();
    setDraft((now) => ({ ...now, ...patch }));
  }, []);
  const save = useCallback(
    async (goOn: boolean) => {
      const found = absenceProblem(draft);
      setProblem(found);
      if (found) return;
      const body = absenceBody(draft);
      const done = await run(() =>
        absence
          ? api.edit('absences', absence.id, body, absence.version)
          : api.create('absences', body, key.current),
      );
      if (!done) return;
      key.current = newIdempotencyKey();
      if (goOn) setDraft(nextPart(draft));
      onSaved(goOn);
    },
    [draft, absence, run, api, onSaved],
  );
  const remove = useCallback(async () => {
    if (!absence) return;
    const done = await run(() => api.remove('absences', absence.id, absence.version));
    if (done) onSaved(false);
  }, [absence, run, api, onSaved]);
  return { draft, set, problem, save, remove, calls };
}

/**
 * An absence with its days and its kind. The parts of a sick note are entered one after the other, because the employer and
 * the state pay different days. There is no field for a diagnosis or the number of the note, and the form says so.
 */
export function AbsenceForm(props: Readonly<AbsenceFormProps>) {
  const { absence, contracts, people, layout, onClose, onSaved } = props;
  const copyOf = useCopy();
  const form = useAbsence(props);
  const { draft, set, problem, calls } = form;
  const fields = { draft, set, problem };
  return (
    <View style={{ gap: space.md }} testID="payroll-absence-form">
      <Hint testID="payroll-absence-privacy">{copyOf('firm.payroll.absence.privacy')}</Hint>
      <WhoAndWhat {...fields} contracts={contracts} people={people} layout={layout} />
      <Hint testID="payroll-absence-split">{copyOf('firm.payroll.absence.split')}</Hint>
      <DaysAndPay {...fields} />
      <PayrollNoticeLine
        notice={calls.notice}
        onReload={() => {
          onSaved(false);
        }}
        testID="payroll-absence-notice"
      />
      <PrimaryButton
        testID="payroll-absence-save"
        label={copyOf('firm.payroll.save')}
        loading={calls.busy}
        onPress={() => {
          fire(form.save(false));
        }}
      />
      {absence ? (
        <DangerAction
          compact
          testID="payroll-absence-delete"
          label={copyOf('firm.payroll.absence.delete')}
          message={copyOf('firm.payroll.absence.delete.what')}
          disabled={calls.busy}
          onConfirm={() => {
            fire(form.remove());
          }}
        />
      ) : (
        <ChipButton
          testID="payroll-absence-next"
          label={copyOf('firm.payroll.absence.next')}
          disabled={calls.busy}
          onPress={() => {
            fire(form.save(true));
          }}
        />
      )}
      <LinkButton
        testID="payroll-absence-cancel"
        label={copyOf('firm.payroll.close')}
        onPress={onClose}
      />
    </View>
  );
}
