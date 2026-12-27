import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { Field, PrimaryButton, Text } from '../../../../components/ui';
import { useCopy } from '../../../../i18n/useCopy';
import { useI18n } from '../../../../providers';
import { space } from '../../../../theme/tokens';
import { fire } from '../../accounting/hooks/useCalls';
import { Caption, ChoiceRow, MultiChoiceRow } from '../../components/FileParts';
import { toggledId } from '../../model/clientFile';
import type { InputSaver } from '../hooks/useInputSaver';
import {
  AMOUNTS,
  type InputDraft,
  type InputProblems,
  NUMBERS,
  type NumberName,
  inputBody,
  inputDraft,
  inputProblems,
} from '../model/inputDraft';
import type { ContractInput, PayrollCode, PayrollLayout } from '../model/types';
import { Hint, PayrollNoticeLine, useCodeName } from './PayrollParts';

type FieldsProps = Readonly<{
  draft: InputDraft;
  set: (draft: InputDraft) => void;
  problems: InputProblems;
  editable: boolean;
}>;

/** The amounts of one part, a field for each kind that is used, and chips that add the others. */
function KindFields({
  part,
  codes,
  draft,
  set,
  problems,
  editable,
}: FieldsProps & { readonly part: 'items' | 'deductions'; readonly codes: PayrollCode[] }) {
  const copyOf = useCopy();
  const { lang } = useI18n();
  const codeName = useCodeName();
  const amounts = draft[part];
  const prefix = part === 'items' ? 'item' : 'deduction';
  const rest = codes.filter((c) => !(c.code in amounts));
  return (
    <>
      <Text variant="label" accessibilityRole="header" aria-level={3}>
        {copyOf(`firm.payroll.inputs.${part}`)}
      </Text>
      {Object.keys(amounts).map((kind) => (
        <Field
          key={kind}
          testID={`payroll-form-${prefix}-${kind}`}
          label={codeName(codes, kind)}
          value={amounts[kind] ?? ''}
          inputMode="decimal"
          editable={editable}
          onChangeText={(value) => {
            set({ ...draft, [part]: { ...amounts, [kind]: value } });
          }}
          {...(problems[`${prefix}:${kind}`] ? { error: copyOf('firm.payroll.wrong.amount') } : {})}
        />
      ))}
      {editable && rest.length > 0 ? (
        <>
          <Caption text={copyOf('firm.payroll.inputs.add')} />
          <ChoiceRow
            id={`payroll-form-add-${prefix}`}
            choices={rest.map((c) => ({ value: c.code, label: c.name[lang] }))}
            value=""
            onChange={(kind) => {
              set({ ...draft, [part]: { ...amounts, [kind]: '' } });
            }}
          />
        </>
      ) : null}
    </>
  );
}

const DAYS: readonly NumberName[] = [
  'daysWorked',
  'hoursWorked',
  'overtimeHours',
  'averagingMonths',
  'averagingOrder',
];
const KNOWN: readonly NumberName[] = ['leaveBalance', 'unpaidDaysBefore'];

function NumberFields({
  names,
  draft,
  set,
  problems,
  editable,
}: FieldsProps & { readonly names: readonly NumberName[] }) {
  const copyOf = useCopy();
  return names.map((name) => (
    <Field
      key={name}
      testID={`payroll-form-${name}`}
      label={copyOf(`firm.payroll.inputs.${name}`)}
      hint={copyOf(`firm.payroll.inputs.${name}.hint`)}
      value={draft.numbers[name]}
      inputMode="numeric"
      editable={editable}
      onChangeText={(value) => {
        set({ ...draft, numbers: { ...draft.numbers, [name]: value } });
      }}
      {...(problems[name]
        ? {
            error: copyOf(`firm.payroll.inputs.wrong.${problems[name]}`, {
              n: String(NUMBERS[name]),
            }),
          }
        : {})}
    />
  ));
}

function AmountFields({ draft, set, problems, editable }: FieldsProps) {
  const copyOf = useCopy();
  return AMOUNTS.map((name) => (
    <Field
      key={name}
      testID={`payroll-form-${name}`}
      label={copyOf(`firm.payroll.inputs.${name}`)}
      hint={copyOf(`firm.payroll.inputs.${name}.hint`)}
      value={draft.amounts[name]}
      inputMode="decimal"
      editable={editable}
      onChangeText={(value) => {
        set({ ...draft, amounts: { ...draft.amounts, [name]: value } });
      }}
      {...(problems[name] ? { error: copyOf('firm.payroll.wrong.amount') } : {})}
    />
  ));
}

/** Which deductions the person agreed to in writing; the engine says when one needs it. */
function Consent({ draft, set, layout }: FieldsProps & { readonly layout: PayrollLayout | null }) {
  const copyOf = useCopy();
  const codeName = useCodeName();
  const kinds = Object.keys(draft.deductions);
  if (kinds.length === 0) return null;
  return (
    <>
      <Caption text={copyOf('firm.payroll.inputs.consent')} />
      <MultiChoiceRow
        id="payroll-form-consent"
        choices={kinds.map((k) => ({ value: k, label: codeName(layout?.deductions, k) }))}
        values={draft.consent}
        onToggle={(kind) => {
          set({ ...draft, consent: toggledId(draft.consent, kind) });
        }}
      />
    </>
  );
}

/** All the numbers of one contract in a month, with a sentence for what only a person knows. */
export function InputForm({
  item,
  layout,
  editable,
  saver,
  onSaved,
}: Readonly<{
  item: ContractInput;
  layout: PayrollLayout | null;
  editable: boolean;
  saver: InputSaver;
  onSaved: () => void;
}>) {
  const copyOf = useCopy();
  const [draft, setDraft] = useState(() => inputDraft(item));
  const [problems, setProblems] = useState<InputProblems>({});
  const save = useCallback(async () => {
    const found = inputProblems(draft);
    setProblems(found);
    if (Object.keys(found).length > 0) return;
    if (await saver.save(item.contractId, inputBody(draft))) onSaved();
  }, [draft, saver, item.contractId, onSaved]);
  const fields = { draft, set: setDraft, problems, editable };
  return (
    <View style={{ gap: space.md }} testID="payroll-input-form">
      <Text variant="caption">
        {copyOf('firm.payroll.contract.title', { number: item.contractNumber })}
      </Text>
      {editable ? null : (
        <Hint testID="payroll-input-locked">{copyOf('firm.payroll.inputs.locked')}</Hint>
      )}
      <NumberFields {...fields} names={DAYS} />
      <KindFields {...fields} part="items" codes={layout?.payItems ?? []} />
      <KindFields {...fields} part="deductions" codes={layout?.deductions ?? []} />
      <Consent {...fields} layout={layout} />
      <Text variant="label" accessibilityRole="header" aria-level={3}>
        {copyOf('firm.payroll.inputs.byHand')}
      </Text>
      <Hint testID="payroll-by-hand">{copyOf('firm.payroll.inputs.byHand.note')}</Hint>
      <NumberFields {...fields} names={KNOWN} />
      <AmountFields {...fields} />
      <Caption text={copyOf('firm.payroll.inputs.changeExplained')} />
      <ChoiceRow
        id="payroll-form-changeExplained"
        choices={['yes', 'no'].map((v) => ({ value: v, label: copyOf(`firm.payroll.${v}`) }))}
        value={draft.changeExplained ? 'yes' : 'no'}
        onChange={(value) => {
          setDraft({ ...draft, changeExplained: value === 'yes' });
        }}
      />
      <PayrollNoticeLine notice={saver.notice} testID="payroll-input-notice" />
      {editable ? (
        <PrimaryButton
          testID="payroll-input-save"
          label={copyOf('firm.payroll.save')}
          loading={saver.busy}
          onPress={() => {
            fire(save());
          }}
        />
      ) : null}
    </View>
  );
}
