import { type Href, useRouter } from 'expo-router';
import { useCopy } from '../../../i18n/useCopy';
import { useClientList } from '../hooks/useClientList';
import { ClientsView } from './ClientsView';
import { FirmFrame } from './FirmParts';

/** The Clients tab. */
export function ClientsScreen() {
  const router = useRouter();
  const copyOf = useCopy();
  const clients = useClientList();
  return (
    <FirmFrame title={copyOf('firm.clients.title')}>
      <ClientsView
        query={clients.query}
        list={clients.list}
        onQuery={clients.setQuery}
        onRetry={clients.retry}
        onMore={clients.loadMore}
        onOpen={(id) => router.push(`/firm/clients/${id}` as Href)}
      />
    </FirmFrame>
  );
}
