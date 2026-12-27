import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { Field, LinkButton, PrimaryButton, SecondaryButton, Text } from '../../../../components/ui';
import { useCopy } from '../../../../i18n/useCopy';
import { useI18n } from '../../../../providers';
import { space } from '../../../../theme/tokens';
import { Fact } from '../../accounting/components/Parts';
import { fire } from '../../accounting/hooks/useCalls';
import { plainAmount } from '../../accounting/model/amounts';
import { monthLabel } from '../../accounting/model/months';
import { Caption, ChoiceRow, Section } from '../../components/FileParts';
import { ChipButton } from '../../components/FirmParts';
import { usePayrollApi, usePayrollCalls } from '../hooks/usePayroll';
import {
  type SettingsDraft,
  type SettingsProblem,
  settingsDraft,
  settingsPatch,
  settingsProblem,
} from '../model/taxPaidDraft';
import type { PayrollRun } from '../model/types';
import { Hint, PayrollNoticeLine } from './PayrollParts';

const TAX_FIELDS = ['month', 'withheld', 'advance'] as const;

/** The tax withheld in the month, by the month it is for. */
function TaxRows({
  rows,
  onChange,
}: Readonly<{
  rows: SettingsDraft['taxPaid'];
  onChange: (rows: SettingsDraft['taxPaid']) => void;
}>) {
  const copyOf = useCopy();
  return (
    <>
      <Caption text={copyOf('firm.payroll.settings.tax')} />
      <Hint>{copyOf('firm.payroll.settings.tax.hint')}</Hint>
      {rows.map((row, i) => (
        <View
          key={`tax-${String(i)}`}
          style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.md }}
        >
          {TAX_FIELDS.map((name) => (
            <View key={name} style={{ flexGrow: 1, minWidth: 140 }}>
              <Field
                testID={`payroll-tax-${name}-${String(i)}`}
                label={copyOf(`firm.payroll.settings.tax.${name}`)}
                value={row[name]}
                onChangeText={(value) => {
                  onChange(rows.map((r, at) => (at === i ? { ...r, [name]: value } : r)));
                }}
              />
            </View>
          ))}
        </View>
      ))}
      <ChipButton
        testID="payroll-tax-add"
        label={copyOf('firm.payroll.settings.tax.add')}
        onPress={() => {
          onChange([...rows, { month: '', withheld: '', advance: '' }]);
        }}
      />
    </>
  );
}

function SettingsForm({ run: month, onDone }: Readonly<{ run: PayrollRun; onDone: () => void }>) {
  const api = usePayrollApi();
  const copyOf = useCopy();
  const calls = usePayrollCalls();
  const { run } = calls;
  const [draft, setDraft] = useState(() => settingsDraft(month));
  const [problem, setProblem] = useState<SettingsProblem | null>(null);
  const save = useCallback(async () => {
    const found = settingsProblem(draft, month.data.period);
    setProblem(found);
    if (found) return;
    const done = await run(() => api.editRun(month.id, settingsPatch(draft), month.version));
    if (done) onDone();
  }, [draft, month, run, api, onDone]);
  return (
    <View style={{ gap: space.md }} testID="payroll-settings-form">
      <Field
        testID="payroll-settings-paidIn"
        label={copyOf('firm.payroll.settings.paidIn')}
        hint={copyOf('firm.payroll.settings.paidIn.hint')}
        value={draft.paidIn}
        onChangeText={(paidIn) => {
          setDraft((now) => ({ ...now, paidIn }));
        }}
        {...(problem === 'paidIn' ? { error: copyOf('firm.payroll.settings.paidIn.wrong') } : {})}
      />
      <Caption text={copyOf('firm.payroll.settings.notAccrued')} />
      <ChoiceRow
        id="payroll-settings-notAccrued"
        choices={['yes', 'no'].map((v) => ({ value: v, label: copyOf(`firm.payroll.${v}`) }))}
        value={draft.notAccrued ? 'yes' : 'no'}
        onChange={(value) => {
          setDraft((now) => ({ ...now, notAccrued: value === 'yes' }));
        }}
      />
      <TaxRows
        rows={draft.taxPaid}
        onChange={(taxPaid) => {
          setDraft((now) => ({ ...now, taxPaid }));
        }}
      />
      {problem === 'taxPaid' ? (
        <Text accessibilityRole="alert">{copyOf('firm.payroll.settings.tax.wrong')}</Text>
      ) : null}
      <PayrollNoticeLine notice={calls.notice} onReload={onDone} testID="payroll-settings-notice" />
      <PrimaryButton
        testID="payroll-settings-save"
        label={copyOf('firm.payroll.save')}
        loading={calls.busy}
        onPress={() => {
          fire(save());
        }}
      />
      <LinkButton
        testID="payroll-settings-cancel"
        label={copyOf('firm.payroll.cancel')}
        onPress={onDone}
      />
    </View>
  );
}

/** When the pay is paid and which tax was withheld: declaration 6 follows from it, and only a person knows it. */
export function RunSettings({
  run,
  editable,
  onChanged,
}: Readonly<{ run: PayrollRun; editable: boolean; onChanged: () => void }>) {
  const copyOf = useCopy();
  const { lang } = useI18n();
  const [editing, setEditing] = useState(false);
  const { paidIn, notAccrued, taxPaid, period } = run.data;
  const done = useCallback(() => {
    setEditing(false);
    onChanged();
  }, [onChanged]);
  return (
    <Section id="payroll-settings" title={copyOf('firm.payroll.settings.title')}>
      {editing && editable ? (
        <SettingsForm run={run} onDone={done} />
      ) : (
        <View style={{ gap: space.sm }}>
          <Fact
            label={copyOf('firm.payroll.settings.paidIn')}
            value={monthLabel(paidIn ?? period)}
          />
          {notAccrued ? (
            <Text variant="label">{copyOf('firm.payroll.settings.notPaid')}</Text>
          ) : null}
          {taxPaid.map((row) => (
            <Fact
              key={row.month}
              label={copyOf('firm.payroll.settings.taxFor', { month: monthLabel(row.month) })}
              value={plainAmount(row.withheld, lang)}
            />
          ))}
          {editable ? (
            <SecondaryButton
              testID="payroll-settings-edit"
              label={copyOf('firm.payroll.settings.edit')}
              onPress={() => {
                setEditing(true);
              }}
            />
          ) : null}
        </View>
      )}
    </Section>
  );
}
