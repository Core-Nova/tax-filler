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
import { toggledId } from '../../model/clientFile';
import { usePayrollApi, usePayrollCalls } from '../hooks/usePayroll';
import {
  CIVIL_FACTS,
  type CivilDraft,
  type CivilProblem,
  civilBody,
  civilDraft,
  civilProblem,
} from '../model/civilDraft';
import { fullName } from '../model/names';
import type { CivilPayment, ListedPerson, PayrollLayout } from '../model/types';
import { Hint, PayrollNoticeLine } from './PayrollParts';

export interface CivilFormProps {
  payment: CivilPayment | null;
  people: ListedPerson[];
  layout: PayrollLayout | null;
  onSaved: () => void;
  onClose: () => void;
}

type FieldsProps = Readonly<{
  draft: CivilDraft;
  set: (patch: Partial<CivilDraft>) => void;
  problem: CivilProblem | null;
}>;

function WhoAndKind({
  draft,
  set,
  problem,
  people,
  layout,
}: FieldsProps & Readonly<Pick<CivilFormProps, 'people' | 'layout'>>) {
  const copyOf = useCopy();
  const { lang } = useI18n();
  return (
    <>
      <Caption text={copyOf('firm.payroll.civil.who')} />
      <ChoiceRow
        id="payroll-civil-person"
        choices={people
          .filter((p) => p.status.key === 'active' || p.id === draft.personId)
          .map((p) => ({ value: p.id, label: fullName(p.data) }))}
        value={draft.personId}
        onChange={(personId) => {
          set({ personId });
        }}
      />
      <Caption text={copyOf('firm.payroll.civil.kind')} />
      <ChoiceRow
        id="payroll-civil-kind"
        choices={(layout?.civilKinds ?? []).map((k) => ({
          value: k.code,
          label: `${k.code} – ${k.name[lang]}`,
        }))}
        value={draft.kind}
        onChange={(kind) => {
          set({ kind });
        }}
      />
      {layout ? null : <Hint>{copyOf('firm.payroll.noLayout')}</Hint>}
      {problem === 'personId' || problem === 'kind' ? (
        <Text accessibilityRole="alert">{copyOf(`firm.payroll.civil.wrong.${problem}`)}</Text>
      ) : null}
    </>
  );
}

const TEXTS = ['amount', 'paidOn', 'contractNumber', 'contractDate', 'days'] as const;

function PaymentFields({ draft, set, problem }: FieldsProps) {
  const copyOf = useCopy();
  return (
    <>
      {TEXTS.map((name) => (
        <Field
          key={name}
          testID={`payroll-civil-${name}`}
          label={copyOf(`firm.payroll.civil.${name}`)}
          value={draft[name]}
          maxLength={40}
          onChangeText={(value) => {
            set({ [name]: value });
          }}
          {...(name === 'days' || name === 'amount'
            ? { hint: copyOf(`firm.payroll.civil.${name}.hint`) }
            : {})}
          {...(name === 'paidOn' ? { hint: copyOf('firm.vat.day.hint') } : {})}
          {...(problem === name ? { error: copyOf(`firm.payroll.civil.wrong.${name}`) } : {})}
        />
      ))}
      <MultiChoiceRow
        id="payroll-civil-fact"
        choices={CIVIL_FACTS.map((f) => ({ value: f, label: copyOf(`firm.payroll.civil.${f}`) }))}
        values={draft.facts}
        onToggle={(name) => {
          const facts = toggledId(draft.facts, name);
          set({ facts: CIVIL_FACTS.filter((f) => facts.includes(f)) });
        }}
      />
    </>
  );
}

/** A payment for work without an employment contract: who, what kind, how much and when it was paid. */
export function CivilForm({ payment, people, layout, onSaved, onClose }: Readonly<CivilFormProps>) {
  const api = usePayrollApi();
  const copyOf = useCopy();
  const calls = usePayrollCalls();
  const { run } = calls;
  const [draft, setDraft] = useState(() => civilDraft(payment));
  const [problem, setProblem] = useState<CivilProblem | null>(null);
  const key = useRef(newIdempotencyKey());
  const set = useCallback((patch: Partial<CivilDraft>) => {
    key.current = newIdempotencyKey();
    setDraft((now) => ({ ...now, ...patch }));
  }, []);
  const save = useCallback(async () => {
    const found = civilProblem(draft);
    setProblem(found);
    if (found) return;
    const body = civilBody(draft);
    const done = await run(() =>
      payment
        ? api.edit('civil-payments', payment.id, body, payment.version)
        : api.create('civil-payments', body, key.current),
    );
    if (done) onSaved();
  }, [draft, payment, run, api, onSaved]);
  const remove = useCallback(async () => {
    if (!payment) return;
    const done = await run(() => api.remove('civil-payments', payment.id, payment.version));
    if (done) onSaved();
  }, [payment, run, api, onSaved]);
  const fields = { draft, set, problem };
  return (
    <View style={{ gap: space.md }} testID="payroll-civil-form">
      <WhoAndKind {...fields} people={people} layout={layout} />
      <PaymentFields {...fields} />
      <PayrollNoticeLine notice={calls.notice} onReload={onSaved} testID="payroll-civil-notice" />
      <PrimaryButton
        testID="payroll-civil-save"
        label={copyOf('firm.payroll.save')}
        loading={calls.busy}
        onPress={() => {
          fire(save());
        }}
      />
      {payment ? (
        <DangerAction
          compact
          testID="payroll-civil-delete"
          label={copyOf('firm.payroll.civil.delete')}
          message={copyOf('firm.payroll.civil.delete.what')}
          disabled={calls.busy}
          onConfirm={() => {
            fire(remove());
          }}
        />
      ) : null}
      <LinkButton
        testID="payroll-civil-cancel"
        label={copyOf('firm.payroll.close')}
        onPress={onClose}
      />
    </View>
  );
}
