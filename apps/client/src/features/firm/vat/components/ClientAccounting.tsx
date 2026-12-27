import type { FirmScreen } from '@taxfiller/api-types';
import { useState } from 'react';
import { View } from 'react-native';
import { useLoad } from '../../../../api/query/useLoad';
import { Text } from '../../../../components/ui';
import { useCopy } from '../../../../i18n/useCopy';
import { space } from '../../../../theme/tokens';
import { ClientBooks } from '../../books/components/ClientBooks';
import { ChoiceRow, Section } from '../../components/FileParts';
import { useFirm } from '../../hooks/FirmProvider';
import { usePageFlags } from '../../hooks/usePageFlags';
import { titleOf } from '../../model/rows';
import { envelopesOf } from '../../model/screens';
import { ClientPayroll } from '../../payroll/components/ClientPayroll';
import { seesPayroll } from '../../payroll/model/access';
import { CorporateYearsCard } from '../../corporate/components/CorporateYearsCard';
import { useAccountingApi } from '../hooks/useAccountingApi';
import { seesAccounting } from '../model/access';
import { AccountingCardGate } from './AccountingGate';
import { ProfileCard } from './ProfileCard';
import { VatMonthsCard } from './VatMonthsCard';

/**
 * The accounting of one company: its profile, its VAT months, company tax years and books once it has one, and its payroll.
 * The profile is read once for all, so a change in one part is never a surprise to the others.
 */
function EntityAccounting({ entityId, payroll }: Readonly<{ entityId: string; payroll: boolean }>) {
  const api = useAccountingApi();
  const profile = useLoad(() => api.profileOf(entityId), entityId);
  const known = profile.state.status === 'ready' ? profile.state.data : null;
  const registered = known !== null && known.data.vatRegistrations.length > 0;
  return (
    <>
      <ProfileCard entityId={entityId} load={profile.state} onReload={profile.reload} />
      {registered ? <VatMonthsCard key={known.version} entityId={entityId} /> : null}
      {known ? (
        <CorporateYearsCard key={`tax-${String(known.version)}`} entityId={entityId} />
      ) : null}
      {payroll ? <ClientPayroll entityId={entityId} profile={profile} /> : null}
      {known ? <ClientBooks entityId={entityId} /> : null}
    </>
  );
}

/** A member who may read only VAT or only payroll sees that one. */
function EntityBooks({ entityId }: Readonly<{ entityId: string }>) {
  const { me } = useFirm();
  const pages = usePageFlags();
  const payroll = seesPayroll(me, pages);
  if (payroll && !seesAccounting(me, pages)) {
    return <ClientPayroll entityId={entityId} profile={null} />;
  }
  return <EntityAccounting entityId={entityId} payroll={payroll} />;
}

function ChosenCompany({
  screen,
  entityId,
}: Readonly<{ screen: FirmScreen; entityId: string | undefined }>) {
  const copyOf = useCopy();
  const entities = envelopesOf(screen, 'entities');
  const [picked, setPicked] = useState('');
  const only = entities.length === 1 ? entities[0]?.id : undefined;
  const shown = entityId ?? only ?? picked;
  if (entities.length === 0) {
    return <Text testID="vat-no-companies">{copyOf('firm.vat.client.noCompanies')}</Text>;
  }
  if (!shown) {
    return (
      <Section id="vat-company" title={copyOf('firm.vat.client.choose')}>
        <ChoiceRow
          id="vat-company"
          choices={entities.map((e) => ({ value: e.id, label: titleOf(e) }))}
          value={picked}
          onChange={setPicked}
        />
      </Section>
    );
  }
  return <EntityBooks key={shown} entityId={shown} />;
}

/** The Accounting tab of a client's page. Books are kept per company, so one is chosen when the client has several. */
export function ClientAccounting(
  props: Readonly<{ screen: FirmScreen; entityId: string | undefined }>,
) {
  const { me } = useFirm();
  const payroll = seesPayroll(me, usePageFlags());
  const chosen = <ChosenCompany {...props} />;
  return (
    <View style={{ gap: space.md }} testID="client-accounting">
      {payroll ? chosen : <AccountingCardGate>{chosen}</AccountingCardGate>}
    </View>
  );
}
