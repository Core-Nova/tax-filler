import { useRouter } from 'expo-router';
import { LinkButton } from '../../../components/ui';
import { useCopy } from '../../../i18n/useCopy';
import { toHref } from '../../../platform';
import { useErasures } from '../hooks/useErasures';
import { Section } from './FileParts';

/**
 * The way to the deletion page: on Settings for the whole firm, on a client's page for that group. Nothing is shown
 * unless the list can be read (the flag is on and the person is a partner).
 */
export function ErasureEntry({ clientId }: Readonly<{ clientId?: string }>) {
  const copyOf = useCopy();
  const router = useRouter();
  const { state } = useErasures();
  if (state !== 'ready') return null;
  const link = (
    <LinkButton
      testID={clientId ? 'client-erasure' : 'settings-erasure-open'}
      align="flex-start"
      label={copyOf(clientId ? 'firm.erasure.entry.client' : 'firm.erasure.entry.firm')}
      onPress={() => {
        const query = clientId ? `?client=${encodeURIComponent(clientId)}` : '';
        router.push(toHref(`/firm/erasure${query}`));
      }}
    />
  );
  if (clientId) return link;
  return (
    <Section
      id="settings-erasure"
      title={copyOf('firm.erasure.title.firm')}
      note={copyOf('firm.erasure.entry.note')}
    >
      {link}
    </Section>
  );
}
