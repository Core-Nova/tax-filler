import { type Href, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { LinkButton } from '../../../components/ui';
import { useI18n } from '../../../providers';
import { useCopy } from '../hooks/useCopy';
import { useFirm } from '../hooks/FirmProvider';
import { useLoad } from '../hooks/useLoad';
import { useLiveRefresh } from '../hooks/FirmLive';
import { envelopesOf } from '../model/screens';
import { titleOf } from '../model/rows';
import { ClientFile } from './ClientFile';
import { ChoiceRow } from './FileParts';
import { ClientOverviewView } from './ClientOverviewView';
import { FirmFrame, LoadGate } from './FirmParts';

/** The overview of one client; records open the record screen. */
export function ClientOverviewScreen({ id }: { id: string }) {
  const { api } = useFirm();
  const router = useRouter();
  const { lang } = useI18n();
  const copyOf = useCopy();
  const [entityId, setEntityId] = useState('');
  const { state, reload } = useLoad(() => api.clientOverview(id), `${lang}:${id}`);
  useLiveRefresh(reload, ['client', 'job', 'request', 'invoice', 'engagement']);
  const open = useCallback(
    (type: string, recordId: string) => router.push(`/firm/record/${type}/${recordId}` as Href),
    [router],
  );
  return (
    <FirmFrame
      title={copyOf('firm.client.title')}
      header={
        <LinkButton
          testID="client-back"
          align="flex-start"
          label={copyOf('firm.back')}
          onPress={() => router.back()}
        />
      }
    >
      <LoadGate load={state} onRetry={reload}>
        {(screen) => (
          <ClientOverviewView
            screen={screen}
            onRetry={reload}
            onOpen={open}
            entityId={entityId || undefined}
            header={
              envelopesOf(screen, 'entities').length > 1 ? (
                <ChoiceRow
                  id="entity-filter"
                  choices={envelopesOf(screen, 'entities').map((e) => ({
                    value: e.id,
                    label: titleOf(e),
                  }))}
                  value={entityId}
                  onChange={setEntityId}
                  none={copyOf('firm.file.allEntities')}
                />
              ) : null
            }
            footer={
              <ClientFile
                clientId={id}
                screen={screen}
                entityId={entityId || undefined}
                onReload={reload}
              />
            }
          />
        )}
      </LoadGate>
    </FirmFrame>
  );
}
