import { Redirect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { Card, Tap, Text } from '../../../components/ui';
import { useLoad } from '../../../api/query/useLoad';
import { useCopy } from '../../../i18n/useCopy';
import { toHref } from '../../../platform';
import { space } from '../../../theme/tokens';
import { useFlag } from '../../flags/useFlag';
import { FirmFrame, LoadGate } from '../../firm/components/FirmParts';
import { usePortal } from '../../portal';
import { useJourneyApi, type PortalPoa } from '../api/journeyApi';
import { POAS_PATH, poaStatusKey } from '../model/journey';
import { PoaDetail, poaTitle } from './PoaDetail';

/** The powers of attorney sent to her, newest first; a tap opens one. */
export function PoaListScreen() {
  const on = useFlag('portal.journey');
  const api = useJourneyApi();
  const { client } = usePortal();
  const router = useRouter();
  const copyOf = useCopy();
  const { state, reload } = useLoad(() => api.poas(client), client ?? '');
  if (!on) return <Redirect href={toHref('/portal')} />;
  return (
    <FirmFrame scroll title={copyOf('portal.poa.title')}>
      <LoadGate load={state} onRetry={reload}>
        {(page) =>
          page.items.length === 0 ? (
            <Text testID="poa-empty">{copyOf('portal.poa.empty')}</Text>
          ) : (
            <View style={{ gap: space.md }} testID="poa-list">
              {page.items.map((poa) => (
                <Card key={poa.id}>
                  <Tap
                    testID={`poa-${poa.id}`}
                    accessibilityRole="button"
                    accessibilityLabel={poaTitle(copyOf, poa)}
                    onPress={() => {
                      router.push(toHref(`${POAS_PATH}/${poa.id}`));
                    }}
                  >
                    <View style={{ gap: space.xs }}>
                      <Text variant="answer">{poaTitle(copyOf, poa)}</Text>
                      <Text variant="label">{copyOf(poaStatusKey(poa))}</Text>
                    </View>
                  </Tap>
                </Card>
              ))}
            </View>
          )
        }
      </LoadGate>
    </FirmFrame>
  );
}

/** One power of attorney: its full text, the approval, her copy and the withdrawal. */
export function PoaScreen({ id }: Readonly<{ id: string }>) {
  const on = useFlag('portal.journey');
  const api = useJourneyApi();
  const { client } = usePortal();
  const copyOf = useCopy();
  const { state, reload } = useLoad(() => api.poas(client), `${client ?? ''}|${id}`);
  const [changed, setChanged] = useState<PortalPoa | null>(null);
  const reread = useCallback(() => {
    setChanged(null);
    reload();
  }, [reload]);
  if (!on) return <Redirect href={toHref('/portal')} />;
  return (
    <FirmFrame scroll title={copyOf('portal.poa.title')}>
      <LoadGate load={state} onRetry={reload}>
        {(page) => {
          const poa = changed ?? page.items.find((p) => p.id === id);
          return poa ? (
            <PoaDetail poa={poa} onChanged={setChanged} onReload={reread} />
          ) : (
            <Text testID="poa-missing">{copyOf('portal.poa.missing')}</Text>
          );
        }}
      </LoadGate>
    </FirmFrame>
  );
}
