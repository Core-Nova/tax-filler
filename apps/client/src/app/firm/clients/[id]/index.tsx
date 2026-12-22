import { useLocalSearchParams } from 'expo-router';
import { ClientOverviewScreen } from '../../../../features/firm/components/ClientOverviewScreen';
import { parseCompany } from '../../../../features/firm/model/clientTabs';

/** `/firm/clients/<id>`: the overview on a wide screen, the summary and the list of the client's pages on a phone. */
export default function FirmClient() {
  const { id, company } = useLocalSearchParams<{ id: string; company?: string }>();
  return <ClientOverviewScreen id={id} company={parseCompany(company)} />;
}
