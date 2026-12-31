import { useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { Field, LinkButton, PrimaryButton, Text } from '../../../components/ui';
import { useCopy } from '../../../i18n/useCopy';
import { toHref } from '../../../platform';
import { useColors } from '../../../providers';
import { space } from '../../../theme/tokens';
import { type ErasureRequestBody, type Handover, nameMatches } from '../model/erasure';
import { Section } from './FileParts';
import { ChipButton } from './FirmParts';

const HANDOVERS: readonly Handover[] = ['received', 'declined'];

/** What goes and what stays. For a client group nothing names a sealed file or why the law may ask for one. */
function WhatHappens({ wholeFirm }: Readonly<{ wholeFirm: boolean }>) {
  const copyOf = useCopy();
  const of = wholeFirm ? 'firm' : 'client';
  return (
    <>
      <Section id="erasure-goes" title={copyOf('firm.erasure.goes.title')}>
        <Text>{copyOf(`firm.erasure.goes.${of}`)}</Text>
        <Text>{copyOf('firm.erasure.goes.backups')}</Text>
      </Section>
      <Section id="erasure-stays" title={copyOf('firm.erasure.stays.title')}>
        <Text>{copyOf('firm.erasure.stays.log')}</Text>
        {wholeFirm ? (
          <Text testID="erasure-stays-sealed">{copyOf('firm.erasure.stays.sealed')}</Text>
        ) : null}
        <Text>{copyOf(`firm.erasure.stays.${of}`)}</Text>
      </Section>
    </>
  );
}

/** The export first, then the partner's own statement; nothing is chosen for them. */
function Statement({
  clientId,
  handover,
  onHandover,
}: Readonly<{
  clientId: string | null;
  handover: Handover | null;
  onHandover: (value: Handover) => void;
}>) {
  const copyOf = useCopy();
  const router = useRouter();
  const exportAt = clientId
    ? `/firm/offboarding?client=${encodeURIComponent(clientId)}`
    : '/firm/settings/portal';
  const label = copyOf('firm.erasure.handover.label');
  return (
    <Section id="erasure-export" title={copyOf('firm.erasure.export.title')}>
      <Text>{copyOf('firm.erasure.export.note')}</Text>
      <LinkButton
        testID="erasure-export-link"
        align="flex-start"
        label={copyOf(clientId ? 'firm.erasure.export.client' : 'firm.erasure.export.firm')}
        onPress={() => {
          router.push(toHref(exportAt));
        }}
      />
      <View accessibilityRole="radiogroup" accessibilityLabel={label} style={{ gap: space.xs }}>
        <Text variant="label">{label}</Text>
        {HANDOVERS.map((value) => (
          <ChipButton
            key={value}
            testID={`erasure-handover-${value}`}
            label={copyOf(`firm.erasure.handover.${value}`)}
            selected={handover === value}
            onPress={() => {
              onHandover(value);
            }}
          />
        ))}
      </View>
    </Section>
  );
}

/**
 * Asking for a deletion, in steps: what goes and stays, the export and the statement about it, then the typed name. The
 * button stays off until both are there, and nothing here submits on Enter.
 */
export function ErasureAsk({
  clientId,
  name,
  busy,
  onAsk,
}: Readonly<{
  clientId: string | null;
  name: string | undefined;
  busy: boolean;
  onAsk: (body: ErasureRequestBody) => void;
}>) {
  const copyOf = useCopy();
  const colors = useColors();
  const [handover, setHandover] = useState<Handover | null>(null);
  const [typed, setTyped] = useState('');
  const ready = handover !== null && nameMatches(typed, name);
  return (
    <>
      <WhatHappens wholeFirm={clientId === null} />
      <Statement clientId={clientId} handover={handover} onHandover={setHandover} />
      <Section id="erasure-ask" title={copyOf('firm.erasure.ask.title')}>
        <Text>{copyOf('firm.erasure.ask.note')}</Text>
        {name ? (
          <Field
            testID="erasure-name"
            label={copyOf(clientId ? 'firm.erasure.name.client' : 'firm.erasure.name.firm', {
              name,
            })}
            value={typed}
            onChangeText={setTyped}
            autoCapitalize="none"
            autoComplete="off"
          />
        ) : (
          <Text testID="erasure-no-name" color={colors.warning}>
            {copyOf('firm.erasure.name.unknown')}
          </Text>
        )}
        <PrimaryButton
          testID="erasure-ask-go"
          label={copyOf(clientId ? 'firm.erasure.ask.client' : 'firm.erasure.ask.firm')}
          loading={busy}
          disabled={!ready}
          hint={ready ? undefined : copyOf('firm.erasure.ask.notReady')}
          onPress={() => {
            if (!ready) return;
            onAsk({ handover, ...(clientId ? { clientId } : {}) });
          }}
        />
      </Section>
    </>
  );
}
