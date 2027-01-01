import { useCallback, useMemo, useRef, useState } from 'react';
import { View } from 'react-native';
import { newIdempotencyKey } from '../../../../api/retryPolicy';
import { Field, LinkButton, PrimaryButton, Text } from '../../../../components/ui';
import { sofiaDay } from '../../../../i18n/dates';
import { useCopy } from '../../../../i18n/useCopy';
import { space } from '../../../../theme/tokens';
import { fire } from '../../accounting/hooks/useCalls';
import { parseDay } from '../../accounting/model/days';
import { usePayrollApi, usePayrollCalls } from '../hooks/usePayroll';
import {
  CONTRACT_STEPS,
  type ContractDraft,
  type ContractProblems,
  amendmentChanges,
  contractCreate,
  contractDraft,
  contractPatch,
  dayBefore,
  stepProblems,
} from '../model/contractDraft';
import type { Contract, PayrollLayout } from '../model/types';
import { ContractFields } from './ContractFields';
import { Hint, PayrollNoticeLine } from './PayrollParts';

/** The draft of a contract, what is wrong in it, and a new key for every change of it. */
function useContractDraft(contract: Contract | null) {
  const today = sofiaDay(new Date());
  const [draft, setDraft] = useState(() => contractDraft(contract, today));
  const [problems, setProblems] = useState<ContractProblems>({});
  const key = useRef(newIdempotencyKey());
  const set = useCallback((patch: Partial<ContractDraft>) => {
    key.current = newIdempotencyKey();
    setDraft((now) => ({ ...now, ...patch }));
  }, []);
  return { draft, set, problems, setProblems, key, today };
}

interface FormProps {
  layout: PayrollLayout | null;
  onSaved: () => void;
  onCancel: () => void;
}

/**
 * A contract in steps: the contract, how the person is insured, the pay. For a new person these follow the step of the
 * person itself. With a contract given it corrects what was typed wrong; an agreement is another form.
 */
export function ContractForm({
  personId,
  contract,
  layout,
  onSaved,
  onCancel,
}: Readonly<FormProps & { personId: string; contract: Contract | null }>) {
  const api = usePayrollApi();
  const copyOf = useCopy();
  const calls = usePayrollCalls();
  const { run } = calls;
  const { draft, set, problems, setProblems, key, today } = useContractDraft(contract);
  const [index, setIndex] = useState(0);
  const step = CONTRACT_STEPS[index] ?? 'contract';
  const last = index === CONTRACT_STEPS.length - 1;
  const next = useCallback(async () => {
    const found = stepProblems(draft, step);
    setProblems(found);
    if (Object.keys(found).length > 0) return;
    if (!last) {
      setIndex(index + 1);
      return;
    }
    const done = await run(() =>
      contract
        ? api.edit(
            'contracts',
            contract.id,
            contractPatch(contract, draft, today),
            contract.version,
          )
        : api.create('contracts', contractCreate(draft, personId), key.current),
    );
    if (done) onSaved();
  }, [draft, step, last, index, contract, today, personId, run, api, key, setProblems, onSaved]);
  return (
    <View style={{ gap: space.md }} testID="payroll-contract-form">
      <Text
        variant="label"
        accessibilityRole="header"
        aria-level={3}
        testID="payroll-contract-step"
      >
        {copyOf('firm.payroll.step', {
          n: String(index + 1),
          of: String(CONTRACT_STEPS.length),
          name: copyOf(`firm.payroll.step.${step}`),
        })}
      </Text>
      <ContractFields step={step} draft={draft} set={set} problems={problems} layout={layout} />
      <PayrollNoticeLine
        notice={calls.notice}
        onReload={onSaved}
        testID="payroll-contract-notice"
      />
      <PrimaryButton
        testID="payroll-contract-next"
        label={copyOf(last ? 'firm.payroll.contract.save' : 'firm.payroll.next')}
        loading={calls.busy}
        onPress={() => {
          fire(next());
        }}
      />
      {index > 0 ? (
        <LinkButton
          testID="payroll-contract-back"
          label={copyOf('firm.payroll.previous')}
          onPress={() => {
            setIndex(index - 1);
          }}
        />
      ) : null}
      <LinkButton
        testID="payroll-contract-cancel"
        label={copyOf('firm.payroll.cancel')}
        onPress={onCancel}
      />
    </View>
  );
}

/** An agreement that changes the contract from a day on. Only what differs from the terms before it is sent. */
export function AmendmentForm({
  contract,
  layout,
  onSaved,
  onCancel,
}: Readonly<FormProps & { contract: Contract }>) {
  const api = usePayrollApi();
  const copyOf = useCopy();
  const calls = usePayrollCalls();
  const { run } = calls;
  const [problems, setProblems] = useState<ContractProblems>({});
  const [from, setFrom] = useState('');
  const [wrong, setWrong] = useState<'date' | 'same' | null>(null);
  // what was typed lies over the terms of the day before the agreement, so an earlier date brings back nothing later
  const [typed, setTyped] = useState<Partial<ContractDraft>>({ agreementNumber: '' });
  const day = parseDay(from);
  const draft = useMemo<ContractDraft>(
    () => ({
      ...contractDraft(contract, day ? dayBefore(day) : sofiaDay(new Date())),
      ...typed,
    }),
    [contract, day, typed],
  );
  const set = useCallback((patch: Partial<ContractDraft>) => {
    setTyped((now) => ({ ...now, ...patch }));
  }, []);
  const save = useCallback(async () => {
    const found = { ...stepProblems(draft, 'insurance'), ...stepProblems(draft, 'pay') };
    const changes = day ? amendmentChanges(contract, draft, day) : {};
    const same = Object.keys(changes).length === 0;
    setProblems(found);
    setWrong(same ? 'same' : null);
    if (day === null) setWrong('date');
    if (Object.keys(found).length > 0 || day === null || same) return;
    const done = await run(() => api.amend(contract.id, day, changes, contract.version));
    if (done) onSaved();
  }, [draft, day, contract, run, api, onSaved]);
  const fields = { draft, set, problems, layout };
  return (
    <View style={{ gap: space.md }} testID="payroll-amend-form">
      <Hint>{copyOf('firm.payroll.amend.note')}</Hint>
      <Field
        testID="payroll-amend-from"
        label={copyOf('firm.payroll.amend.from')}
        hint={copyOf('firm.vat.day.hint')}
        value={from}
        onChangeText={setFrom}
        {...(wrong === 'date' ? { error: copyOf('firm.vat.wrong.date') } : {})}
      />
      <Field
        testID="payroll-amend-agreementNumber"
        label={copyOf('firm.payroll.amend.number')}
        value={draft.agreementNumber}
        maxLength={40}
        onChangeText={(agreementNumber) => {
          set({ agreementNumber });
        }}
      />
      <ContractFields step="pay" {...fields} />
      <ContractFields step="insurance" {...fields} />
      {wrong === 'same' ? (
        <Text accessibilityRole="alert" testID="payroll-amend-same">
          {copyOf('firm.payroll.amend.same')}
        </Text>
      ) : null}
      <PayrollNoticeLine notice={calls.notice} onReload={onSaved} testID="payroll-amend-notice" />
      <PrimaryButton
        testID="payroll-amend-save"
        label={copyOf('firm.payroll.amend.save')}
        loading={calls.busy}
        onPress={() => {
          fire(save());
        }}
      />
      <LinkButton
        testID="payroll-amend-cancel"
        label={copyOf('firm.payroll.cancel')}
        onPress={onCancel}
      />
    </View>
  );
}
