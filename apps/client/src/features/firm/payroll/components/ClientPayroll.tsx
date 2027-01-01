import { useLoad } from '../../../../api/query/useLoad';
import { Text } from '../../../../components/ui';
import { sofiaDay } from '../../../../i18n/dates';
import { useCopy } from '../../../../i18n/useCopy';
import { useLayout, usePayrollApi } from '../hooks/usePayroll';
import { EmployerCard, type ProfileLoad } from './EmployerCard';
import { MonthRecords } from './MonthRecords';
import { PayrollCardGate } from './PayrollParts';
import { PeopleCard } from './PeopleCard';
import { RunsCard } from './RunsCard';

interface ClientPayrollProps {
  entityId: string;
  /** The accounting profile, which says what the company is as an employer; null when the member may not read it. */
  profile: ProfileLoad | null;
}

function EmployerPayroll({ entityId, profile }: Readonly<ClientPayrollProps>) {
  const api = usePayrollApi();
  const layout = useLayout(sofiaDay(new Date()).slice(0, 4));
  const people = useLoad(() => api.people(entityId), entityId);
  return (
    <>
      {profile ? <EmployerCard entityId={entityId} load={profile} layout={layout} /> : null}
      <RunsCard entityId={entityId} />
      <PeopleCard
        entityId={entityId}
        load={people.state}
        layout={layout}
        onReload={people.reload}
      />
      {people.state.status === 'ready' ? (
        <MonthRecords entityId={entityId} people={people.state.data.items} />
      ) : null}
    </>
  );
}

/** The payroll of one company in the client's Accounting tab: the employer, the months, the people and what happened in a month. */
export function ClientPayroll(props: Readonly<ClientPayrollProps>) {
  const copyOf = useCopy();
  return (
    <>
      <Text variant="answer" accessibilityRole="header" aria-level={2} testID="payroll-heading">
        {copyOf('firm.payroll.title')}
      </Text>
      <PayrollCardGate>
        <EmployerPayroll {...props} />
      </PayrollCardGate>
    </>
  );
}
