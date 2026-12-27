import type { FirmScreen } from '@taxfiller/api-types';
import { useState } from 'react';
import { View } from 'react-native';
import { useLoad } from '../../../../api/query/useLoad';
import { Text } from '../../../../components/ui';
import { useCopy } from '../../../../i18n/useCopy';
import { space } from '../../../../theme/tokens';
import { ChoiceRow, Section } from '../../components/FileParts';
import { titleOf } from '../../model/rows';
import { envelopesOf } from '../../model/screens';
import { useAccountingApi } from '../hooks/useAccountingApi';
import { AccountingCardGate } from './AccountingGate';
import { ProfileCard } from './ProfileCard';
import { VatMonthsCard } from './VatMonthsCard';

/** The accounting of one company: its profile, and its VAT months once it has one. */
function EntityAccounting({ entityId }: Readonly<{ entityId: string }>) {
  const api = useAccountingApi();
  const profile = useLoad(() => api.profileOf(entityId), entityId);
  const known = profile.state.status === 'ready' ? profile.state.data : null;
  const registered = known !== null && known.data.vatRegistrations.length > 0;
  return (
    <>
      <ProfileCard entityId={entityId} load={profile.state} onReload={profile.reload} />
      {registered ? <VatMonthsCard key={known.version} entityId={entityId} /> : null}
    </>
  );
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
  return <EntityAccounting key={shown} entityId={shown} />;
}

/** The Accounting tab of a client's page. Books are kept per company, so one is chosen when the client has several. */
export function ClientAccounting(
  props: Readonly<{ screen: FirmScreen; entityId: string | undefined }>,
) {
  return (
    <View style={{ gap: space.md }} testID="client-accounting">
      <AccountingCardGate>
        <ChosenCompany {...props} />
      </AccountingCardGate>
    </View>
  );
}
