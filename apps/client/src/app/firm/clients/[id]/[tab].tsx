import { Redirect, useLocalSearchParams } from 'expo-router';
import { ClientOverviewScreen } from '../../../../features/firm/components/ClientOverviewScreen';
import { toHref } from '../../../../platform';
import {
  clientHref,
  parseClientTab,
  parseCompany,
} from '../../../../features/firm/model/clientTabs';

/**
 * `/firm/clients/<id>/<overview|work|documents|messages|accounting|compliance|billing>`, with `?company=<id>` for the company
 * switch; any other tab goes to the client's own page. Each tab is a screen of the clients stack (its own history entry).
 */
export default function FirmClientTab() {
  const { id, tab, company } = useLocalSearchParams<{
    id: string;
    tab?: string;
    company?: string;
  }>();
  const parsed = parseClientTab(tab);
  if (!parsed) return <Redirect href={toHref(clientHref(id))} />;
  return (
    <ClientOverviewScreen
      key={`${id}:${parsed}`}
      id={id}
      tab={parsed}
      company={parseCompany(company)}
    />
  );
}
