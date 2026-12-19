import { FlatList, View } from 'react-native';
import { Field, Text } from '../../../components/ui';
import { useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import { useCopy } from '../../../i18n/useCopy';
import type { ClientList } from '../hooks/useClientList';
import type { Load } from '../../../api/query/useLoad';
import { rowOf } from '../model/rows';
import { LoadGate, RowCard } from './FirmParts';

/** The Clients tab: a search box over a virtualised list that loads the next page near its end. */
export function ClientsView({
  query,
  list,
  onQuery,
  onRetry,
  onMore,
  onOpen,
}: {
  query: string;
  list: ClientList;
  onQuery: (text: string) => void;
  onRetry: () => void;
  onMore: () => void;
  onOpen: (id: string) => void;
}) {
  const copyOf = useCopy();
  const { lang } = useI18n();
  const load: Load<Extract<ClientList, { status: 'ready' }>> =
    list.status === 'ready'
      ? { status: 'ready', data: list }
      : list.status === 'error'
        ? { status: 'error', code: 'generic' }
        : list;
  return (
    <>
      <Field
        testID="clients-search"
        label={copyOf('firm.clients.search')}
        placeholder={copyOf('firm.clients.searchHint')}
        value={query}
        onChangeText={onQuery}
        autoCapitalize="none"
        returnKeyType="search"
      />
      <LoadGate load={load} onRetry={onRetry}>
        {(data) => (
          <FlatList
            testID="clients-list"
            style={{ flex: 1 }}
            contentContainerStyle={{ gap: space.md, paddingBottom: space.xl }}
            data={data.items}
            keyExtractor={(item) => item.id}
            onEndReached={onMore}
            onEndReachedThreshold={0.5}
            ListEmptyComponent={<Text testID="clients-empty">{copyOf('firm.clients.empty')}</Text>}
            ListFooterComponent={data.more ? <View testID="clients-more" /> : undefined}
            renderItem={({ item }) => (
              <RowCard row={rowOf(item, lang)} onOpen={() => onOpen(item.id)} />
            )}
          />
        )}
      </LoadGate>
    </>
  );
}
