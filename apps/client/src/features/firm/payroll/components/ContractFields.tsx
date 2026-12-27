import { Field } from '../../../../components/ui';
import { useCopy } from '../../../../i18n/useCopy';
import { useI18n } from '../../../../providers';
import { CodeField } from '../../accounting/components/CodeField';
import { Caption, ChoiceRow } from '../../components/FileParts';
import type { ContractDraft, ContractProblems, ContractStep } from '../model/contractDraft';
import type { PayrollCode, PayrollLayout } from '../model/types';
import { Hint } from './PayrollParts';

export type ContractFieldsProps = Readonly<{
  draft: ContractDraft;
  set: (patch: Partial<ContractDraft>) => void;
  problems: ContractProblems;
  layout: PayrollLayout | null;
}>;

type TextName = Exclude<keyof ContractDraft, 'main' | 'disabilityEnterprise'>;

/** Fields with a sentence under them that says what they are for. */
const HINTED = new Set<TextName>([
  'startedOn',
  'endedOn',
  'registerStartedOn',
  'accidentActivity',
  'personActivity',
  'positionCode',
  'agreedDailyHours',
  'seniorityFrom',
  'seniorityPercent',
  'basicPay',
]);

function TextFields({
  names,
  draft,
  set,
  problems,
}: Omit<ContractFieldsProps, 'layout'> & { readonly names: readonly TextName[] }) {
  const copyOf = useCopy();
  return names.map((name) => {
    const problem = problems[name];
    return (
      <Field
        key={name}
        testID={`payroll-contract-${name}`}
        label={copyOf(`firm.payroll.contract.${name}`)}
        value={draft[name]}
        maxLength={name === 'positionName' ? 200 : 40}
        onChangeText={(value) => {
          set({ [name]: value });
        }}
        {...(HINTED.has(name) ? { hint: copyOf(`firm.payroll.contract.${name}.hint`) } : {})}
        {...(problem ? { error: copyOf(`firm.payroll.wrong.${problem}`) } : {})}
      />
    );
  });
}

type CodeName = 'insuredKind' | 'floorRow' | 'professionGroup' | 'accidentActivity';

function CodeFields({
  names,
  draft,
  set,
  problems,
  layout,
}: ContractFieldsProps & { readonly names: readonly CodeName[] }) {
  const copyOf = useCopy();
  const codes: Record<CodeName, Pick<PayrollCode, 'code' | 'name'>[]> = {
    insuredKind: layout?.insuredKinds ?? [],
    floorRow: (layout?.floors ?? []).map((f) => ({ code: String(f.row), name: f.name })),
    professionGroup: layout?.professionGroups ?? [],
    accidentActivity: layout?.activities ?? [],
  };
  return names.map((name) => {
    const problem = problems[name];
    return (
      <CodeField
        key={name}
        id={`payroll-contract-${name}`}
        label={copyOf(`firm.payroll.contract.${name}`)}
        codes={codes[name]}
        value={draft[name]}
        onChange={(value) => {
          set({ [name]: value });
        }}
        {...(problem ? { error: copyOf(`firm.payroll.wrong.${problem}`) } : {})}
      />
    );
  });
}

/** A question with a yes and a no, for what is a fact and not a text. */
function YesNo({
  name,
  value,
  onChange,
}: Readonly<{ name: string; value: boolean; onChange: (value: boolean) => void }>) {
  const copyOf = useCopy();
  return (
    <>
      <Caption text={copyOf(`firm.payroll.contract.${name}`)} />
      <ChoiceRow
        id={`payroll-contract-${name}`}
        choices={['yes', 'no'].map((v) => ({ value: v, label: copyOf(`firm.payroll.${v}`) }))}
        value={value ? 'yes' : 'no'}
        onChange={(chosen) => {
          onChange(chosen === 'yes');
        }}
      />
    </>
  );
}

/** The minimum insurable income of the chosen row and group, so the person sees at once what the choice means. */
function FloorHint({ draft, layout }: ContractFieldsProps) {
  const copyOf = useCopy();
  const { lang } = useI18n();
  const row = layout?.floors.find((f) => String(f.row) === draft.floorRow.trim());
  if (!row) return <Hint>{copyOf('firm.payroll.contract.floorRow.hint')}</Hint>;
  return <Hint>{copyOf('firm.payroll.contract.floorRow.chosen', { name: row.name[lang] })}</Hint>;
}

function InsuranceFields(props: ContractFieldsProps) {
  const copyOf = useCopy();
  const { draft, set, layout } = props;
  return (
    <>
      <TextFields {...props} names={['positionName']} />
      <CodeFields {...props} names={['insuredKind']} />
      {layout ? null : <Hint>{copyOf('firm.payroll.noLayout')}</Hint>}
      <Caption text={copyOf('firm.payroll.contract.category')} />
      <ChoiceRow
        id="payroll-contract-category"
        choices={['1', '2', '3'].map((c) => ({
          value: c,
          label: copyOf('firm.payroll.contract.category.n', { n: c }),
        }))}
        value={draft.category}
        onChange={(category) => {
          set({ category });
        }}
      />
      <CodeFields {...props} names={['floorRow']} />
      <FloorHint {...props} />
      <CodeFields {...props} names={['professionGroup', 'accidentActivity']} />
      <Hint>{copyOf('firm.payroll.contract.accidentActivity.hint')}</Hint>
      <TextFields {...props} names={['positionCode', 'personActivity']} />
      <YesNo
        name="disabilityEnterprise"
        value={draft.disabilityEnterprise}
        onChange={(disabilityEnterprise) => {
          set({ disabilityEnterprise });
        }}
      />
    </>
  );
}

/** The fields of one step of a contract. Names and codes come from the rule pack of the year. */
export function ContractFields({
  step,
  ...props
}: ContractFieldsProps & { readonly step: ContractStep }) {
  const { draft, set } = props;
  if (step === 'insurance') return <InsuranceFields {...props} />;
  if (step === 'pay') {
    return (
      <TextFields
        {...props}
        names={[
          'basicPay',
          'agreedDailyHours',
          'statutoryDailyHours',
          'seniorityFrom',
          'seniorityPercent',
        ]}
      />
    );
  }
  return (
    <>
      <TextFields {...props} names={['number', 'signedOn', 'startedOn', 'endedOn']} />
      <YesNo
        name="main"
        value={draft.main}
        onChange={(main) => {
          set({ main });
        }}
      />
      <TextFields {...props} names={['registerStartedOn', 'registerEndedOn']} />
    </>
  );
}
