import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { DangerAction } from '../../../../components/ConfirmDialog';
import { Text } from '../../../../components/ui';
import { formatDate } from '../../../../i18n/dates';
import { useCopy } from '../../../../i18n/useCopy';
import { useColors, useI18n } from '../../../../providers';
import { space, stroke } from '../../../../theme/tokens';
import { Fact } from '../../accounting/components/Parts';
import { HistoryLines } from '../../accounting/components/HistoryLines';
import { fire } from '../../accounting/hooks/useCalls';
import { ChipButton } from '../../components/FirmParts';
import { useFirm } from '../../hooks/FirmProvider';
import { useDirectory } from '../../hooks/useDirectory';
import { usePayrollApi, usePayrollCalls } from '../hooks/usePayroll';
import { canWritePayroll } from '../model/access';
import type { Contract, ContractTerms, PayrollLayout } from '../model/types';
import { AmendmentForm, ContractForm } from './ContractForm';
import { PayrollNoticeLine, useCodeName, useMoney } from './PayrollParts';

/** One set of terms: from which day, the pay, the hours and how the person is insured. */
function TermsLines({
  terms,
  layout,
  amended,
}: Readonly<{ terms: ContractTerms; layout: PayrollLayout | null; amended: boolean }>) {
  const copyOf = useCopy();
  const { lang } = useI18n();
  const codeName = useCodeName();
  const money = useMoney(layout?.currency ?? '');
  const kind = codeName(layout?.insuredKinds, terms.insuredKind);
  return (
    <View style={{ gap: space.xs }} accessibilityRole="listitem">
      <Text variant="label">
        {copyOf(amended ? 'firm.payroll.terms.agreement' : 'firm.payroll.terms.first', {
          from: formatDate(terms.from, lang),
          number: terms.agreementNumber ?? '',
        })}
      </Text>
      <Fact label={copyOf('firm.payroll.contract.basicPay')} value={money(terms.basicPay)} />
      <Fact
        label={copyOf('firm.payroll.terms.hours')}
        value={copyOf('firm.payroll.terms.hoursOf', {
          agreed: terms.agreedDailyHours,
          full: terms.statutoryDailyHours,
        })}
      />
      <Fact
        label={copyOf('firm.payroll.contract.insuredKind')}
        value={`${terms.insuredKind} – ${kind}`}
      />
      {terms.positionName ? (
        <Fact label={copyOf('firm.payroll.contract.positionName')} value={terms.positionName} />
      ) : null}
      {terms.seniorityFrom ? (
        <Fact
          label={copyOf('firm.payroll.contract.seniorityFrom')}
          value={formatDate(terms.seniorityFrom, lang)}
        />
      ) : null}
    </View>
  );
}

type Open = 'none' | 'edit' | 'amend' | 'history';

function ContractActions({
  contract,
  onOpen,
  onChanged,
}: Readonly<{ contract: Contract; onOpen: (open: Open) => void; onChanged: () => void }>) {
  const api = usePayrollApi();
  const copyOf = useCopy();
  const { me } = useFirm();
  const calls = usePayrollCalls();
  const { run } = calls;
  const remove = useCallback(async () => {
    const done = await run(() => api.remove('contracts', contract.id, contract.version));
    if (done) onChanged();
  }, [run, api, contract.id, contract.version, onChanged]);
  const write = canWritePayroll(me);
  return (
    <View style={{ gap: space.sm }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
        {(write ? (['amend', 'edit', 'history'] as const) : (['history'] as const)).map((name) => (
          <ChipButton
            key={name}
            testID={`payroll-contract-${name}-${contract.id}`}
            label={copyOf(`firm.payroll.contract.do.${name}`)}
            disabled={calls.busy}
            onPress={() => {
              onOpen(name);
            }}
          />
        ))}
      </View>
      {write && contract.actions.some((a) => a.kind === 'delete') ? (
        <DangerAction
          compact
          testID={`payroll-contract-delete-${contract.id}`}
          label={copyOf('firm.payroll.contract.delete')}
          message={copyOf('firm.payroll.contract.delete.what')}
          disabled={calls.busy}
          onConfirm={() => {
            fire(remove());
          }}
        />
      ) : null}
      <PayrollNoticeLine
        notice={calls.notice}
        onReload={onChanged}
        testID="payroll-contract-delete-notice"
      />
    </View>
  );
}

/** One contract of a person: its days, its terms by date with the newest first, and what can be done with it. */
export function ContractView({
  contract,
  layout,
  onChanged,
}: Readonly<{ contract: Contract; layout: PayrollLayout | null; onChanged: () => void }>) {
  const api = usePayrollApi();
  const copyOf = useCopy();
  const colors = useColors();
  const { lang } = useI18n();
  const { memberName } = useDirectory();
  const [open, setOpen] = useState<Open>('none');
  const close = useCallback(() => {
    setOpen('none');
  }, []);
  const saved = useCallback(() => {
    setOpen('none');
    onChanged();
  }, [onChanged]);
  const { data } = contract;
  const form = { contract, layout, onSaved: saved, onCancel: close };
  if (open === 'edit') return <ContractForm personId={data.personId} {...form} />;
  if (open === 'amend') return <AmendmentForm {...form} />;
  const terms = [...data.terms].sort((a, b) => b.from.localeCompare(a.from));
  return (
    <View
      testID={`payroll-contract-${contract.id}`}
      style={{
        gap: space.md,
        paddingTop: space.md,
        borderTopWidth: stroke.hairline,
        borderColor: colors.border,
      }}
    >
      <View style={{ gap: space.xs }}>
        <Text variant="answer">
          {copyOf('firm.payroll.contract.title', { number: data.number })}
        </Text>
        <Text variant="label">
          {copyOf(data.endedOn ? 'firm.vat.profile.between' : 'firm.vat.profile.since', {
            from: formatDate(data.startedOn, lang),
            to: data.endedOn ? formatDate(data.endedOn, lang) : '',
          })}
        </Text>
        {data.main ? null : <Text variant="caption">{copyOf('firm.payroll.contract.second')}</Text>}
      </View>
      <View style={{ gap: space.md }} accessibilityRole="list">
        {terms.map((t) => (
          <TermsLines key={t.from} terms={t} layout={layout} amended={t.from !== data.startedOn} />
        ))}
      </View>
      <ContractActions
        contract={contract}
        onOpen={(next) => {
          setOpen(open === next ? 'none' : next);
        }}
        onChanged={onChanged}
      />
      {open === 'history' ? (
        <HistoryLines
          scope="payroll"
          load={() => api.historyOf('contracts', contract.id)}
          loadKey={`${contract.id}:${String(contract.version)}`}
          memberName={memberName}
        />
      ) : null}
    </View>
  );
}
