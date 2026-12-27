import { useCallback, useState } from 'react';
import { View } from 'react-native';
import type { Load } from '../../../../api/query/useLoad';
import { newIdempotencyKey } from '../../../../api/retryPolicy';
import { Field, LinkButton, PrimaryButton, SecondaryButton, Text } from '../../../../components/ui';
import { formatDate } from '../../../../i18n/dates';
import { useCopy } from '../../../../i18n/useCopy';
import { useI18n } from '../../../../providers';
import { space } from '../../../../theme/tokens';
import { CodeField } from '../../accounting/components/CodeField';
import { Fact } from '../../accounting/components/Parts';
import { fire } from '../../accounting/hooks/useCalls';
import { ChoiceRow, Section } from '../../components/FileParts';
import { LoadGate } from '../../components/FirmParts';
import { useFirm } from '../../hooks/FirmProvider';
import { can } from '../../model/more';
import { useAccountingApi } from '../../vat/hooks/useAccountingApi';
import type { AccountingProfile } from '../../vat/model/types';
import { usePayrollCalls } from '../hooks/usePayroll';
import {
  type EmployerProblem,
  employerDraft,
  employerFacts,
  employerPeriods,
  employerProblem,
} from '../model/employer';
import type { PayrollLayout } from '../model/types';
import { PayrollNoticeLine, useCodeName } from './PayrollParts';

function EmployerForm({
  entityId,
  profile,
  layout,
  onDone,
}: Readonly<{
  entityId: string;
  profile: AccountingProfile | null;
  layout: PayrollLayout | null;
  onDone: () => void;
}>) {
  const api = useAccountingApi();
  const copyOf = useCopy();
  const calls = usePayrollCalls();
  const { run } = calls;
  const [draft, setDraft] = useState(() => employerDraft(profile));
  const [problem, setProblem] = useState<EmployerProblem | null>(null);
  const save = useCallback(async () => {
    const found = employerProblem(draft);
    setProblem(found);
    if (found) return;
    const payroll = employerPeriods(draft, profile?.data.payroll ?? []);
    const done = await run(() =>
      profile
        ? api.editProfile(profile.id, { payroll }, profile.version)
        : api.createProfile({ entityId, payroll }, newIdempotencyKey()),
    );
    if (done) onDone();
  }, [draft, profile, entityId, run, api, onDone]);
  return (
    <View style={{ gap: space.md }} testID="payroll-employer-form">
      <ChoiceRow
        id="payroll-employer-has"
        choices={['yes', 'no'].map((v) => ({
          value: v,
          label: copyOf(`firm.payroll.employer.has.${v}`),
        }))}
        value={draft.hasEmployees ? 'yes' : 'no'}
        onChange={(value) => {
          setDraft((now) => ({ ...now, hasEmployees: value === 'yes' }));
        }}
      />
      <CodeField
        id="payroll-employer-activity"
        label={copyOf('firm.payroll.employer.activity')}
        codes={layout?.activities ?? []}
        value={draft.activityCode}
        onChange={(activityCode) => {
          setDraft((now) => ({ ...now, activityCode }));
        }}
        {...(problem === 'activityCode'
          ? { error: copyOf('firm.payroll.employer.activity.wrong') }
          : {})}
      />
      <Field
        testID="payroll-employer-from"
        label={copyOf('firm.payroll.employer.from')}
        hint={copyOf('firm.payroll.employer.from.hint')}
        value={draft.from}
        onChangeText={(from) => {
          setDraft((now) => ({ ...now, from }));
        }}
        {...(problem === 'from' ? { error: copyOf('firm.vat.wrong.date') } : {})}
      />
      <PayrollNoticeLine notice={calls.notice} onReload={onDone} testID="payroll-employer-notice" />
      <PrimaryButton
        testID="payroll-employer-save"
        label={copyOf('firm.payroll.save')}
        loading={calls.busy}
        onPress={() => {
          fire(save());
        }}
      />
      <LinkButton
        testID="payroll-employer-cancel"
        label={copyOf('firm.payroll.cancel')}
        onPress={onDone}
      />
    </View>
  );
}

function EmployerFacts({
  profile,
  layout,
}: Readonly<{ profile: AccountingProfile | null; layout: PayrollLayout | null }>) {
  const copyOf = useCopy();
  const { lang } = useI18n();
  const codeName = useCodeName();
  const facts = employerFacts(profile);
  if (!facts) {
    return <Text testID="payroll-employer-none">{copyOf('firm.payroll.employer.none')}</Text>;
  }
  return (
    <View style={{ gap: space.xs }} testID="payroll-employer-facts">
      <Text>
        {copyOf(
          facts.hasEmployees ? 'firm.payroll.employer.has.yes' : 'firm.payroll.employer.has.no',
        )}
      </Text>
      <Fact
        label={copyOf('firm.payroll.employer.activity')}
        value={
          facts.activityCode
            ? `${facts.activityCode} – ${codeName(layout?.activities, facts.activityCode)}`
            : copyOf('firm.vat.profile.notSet')
        }
      />
      <Fact label={copyOf('firm.payroll.employer.from')} value={formatDate(facts.from, lang)} />
    </View>
  );
}

/** The accounting profile as its card reads it. */
export interface ProfileLoad {
  state: Load<AccountingProfile | null>;
  reload: () => void;
}

/** What the company is as an employer. It lives in the accounting profile, so it needs the accounting permission. */
export function EmployerCard({
  entityId,
  load,
  layout,
}: Readonly<{ entityId: string; load: ProfileLoad; layout: PayrollLayout | null }>) {
  const copyOf = useCopy();
  const { me } = useFirm();
  const { state, reload } = load;
  const [editing, setEditing] = useState(false);
  const done = useCallback(() => {
    setEditing(false);
    reload();
  }, [reload]);
  return (
    <Section id="payroll-employer" title={copyOf('firm.payroll.employer.title')}>
      <LoadGate load={state} onRetry={reload}>
        {(profile) =>
          editing ? (
            <EmployerForm entityId={entityId} profile={profile} layout={layout} onDone={done} />
          ) : (
            <View style={{ gap: space.md }}>
              <EmployerFacts profile={profile} layout={layout} />
              {can(me, 'accounting.write') ? (
                <SecondaryButton
                  testID="payroll-employer-edit"
                  label={copyOf('firm.payroll.employer.edit')}
                  onPress={() => {
                    setEditing(true);
                  }}
                />
              ) : null}
            </View>
          )
        }
      </LoadGate>
    </Section>
  );
}
