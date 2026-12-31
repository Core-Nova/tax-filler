import { useState } from 'react';
import { View } from 'react-native';
import { Field, LinkButton, SecondaryButton, Text } from '../../../components/ui';
import { formatDate, formatDateTime } from '../../../i18n/dates';
import { useCopy } from '../../../i18n/useCopy';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import type { ErasureMoves } from '../hooks/useErasures';
import { useFirm } from '../hooks/FirmProvider';
import {
  type Erasure,
  isActive,
  keptLines,
  nameMatches,
  reasonKey,
  serviceStateKey,
} from '../model/erasure';
import { Section } from './FileParts';

/** Where every service stands, in words. */
function Services({ erasure }: Readonly<{ erasure: Erasure }>) {
  const copyOf = useCopy();
  return (
    <Section id="erasure-services" title={copyOf('firm.erasure.services.title')}>
      <View accessibilityRole="list" style={{ gap: space.sm }}>
        {erasure.services.map((service) => (
          <View
            key={service.service}
            accessibilityRole="listitem"
            testID={`erasure-service-${service.service}`}
          >
            <Text variant="label">{copyOf(`firm.erasure.service.${service.service}`)}</Text>
            <Text>{copyOf(serviceStateKey(service, erasure.status))}</Text>
            {service.reasons.map((reason) => (
              <Text key={reason}>{copyOf(reasonKey(reason, erasure.clientId))}</Text>
            ))}
          </View>
        ))}
      </View>
    </Section>
  );
}

function KeptList({ erasure }: Readonly<{ erasure: Erasure }>) {
  const copyOf = useCopy();
  const { lang } = useI18n();
  const lines = keptLines(erasure);
  if (lines.length === 0) return null;
  return (
    <Section id="erasure-kept" title={copyOf('firm.erasure.kept.title')}>
      <View accessibilityRole="list" style={{ gap: space.xs }}>
        {lines.map((line) => (
          <View key={line.key} accessibilityRole="listitem">
            <Text>
              {line.until
                ? copyOf('firm.erasure.kept.until', {
                    what: copyOf(line.key),
                    date: formatDate(line.until, lang),
                  })
                : copyOf(line.key)}
            </Text>
          </View>
        ))}
      </View>
    </Section>
  );
}

/** The second confirmation, in two presses with the typed name between them. */
function Confirm({
  erasure,
  name,
  moves,
}: Readonly<{ erasure: Erasure; name: string | undefined; moves: ErasureMoves }>) {
  const copyOf = useCopy();
  const { me } = useFirm();
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState('');
  const own = erasure.requestedBy === me.memberId;
  const ready = nameMatches(typed, name);
  return (
    <Section id="erasure-confirm" title={copyOf('firm.erasure.confirm.title')}>
      <Text testID="erasure-confirm-note">
        {copyOf(own ? 'firm.erasure.confirm.own' : 'firm.erasure.confirm.other')}
      </Text>
      {open && name ? (
        <>
          <Field
            testID="erasure-confirm-name"
            label={copyOf(
              erasure.clientId ? 'firm.erasure.name.client' : 'firm.erasure.name.firm',
              { name },
            )}
            value={typed}
            onChangeText={setTyped}
            autoCapitalize="none"
            autoComplete="off"
          />
          <SecondaryButton
            testID="erasure-confirm-go"
            label={copyOf('firm.erasure.confirm.go')}
            disabled={!ready || moves.busy}
            onPress={() => {
              if (ready) moves.run({ kind: 'confirm', id: erasure.id });
            }}
          />
          <LinkButton
            testID="erasure-confirm-close"
            align="flex-start"
            label={copyOf('firm.erasure.confirm.close')}
            onPress={() => {
              setOpen(false);
              setTyped('');
            }}
          />
        </>
      ) : (
        <SecondaryButton
          testID="erasure-confirm-open"
          label={copyOf('firm.erasure.confirm.open')}
          disabled={!name}
          onPress={() => {
            setOpen(true);
          }}
        />
      )}
    </Section>
  );
}

/** Who asked, when, what was said about the export and how long there is to change one's mind. */
function Summary({
  erasure,
  moves,
  askedBy,
}: Readonly<{ erasure: Erasure; moves: ErasureMoves; askedBy: string }>) {
  const copyOf = useCopy();
  const colors = useColors();
  const { lang } = useI18n();
  return (
    <Section id="erasure-status" title={copyOf('firm.erasure.status.title')}>
      <Text testID="erasure-status-line" variant="label">
        {copyOf(`firm.erasure.status.${erasure.status}`)}
      </Text>
      <Text testID="erasure-asked">
        {copyOf('firm.erasure.askedBy', {
          who: askedBy,
          when: formatDateTime(erasure.requestedAt, lang),
        })}
      </Text>
      <Text>{copyOf(`firm.erasure.stated.${erasure.handover}`)}</Text>
      {erasure.status === 'waiting' && erasure.notBefore ? (
        <Text testID="erasure-until">
          {copyOf('firm.erasure.until', { date: formatDate(erasure.notBefore, lang) })}
        </Text>
      ) : null}
      {isActive(erasure) && erasure.cancellable ? (
        <>
          <Text color={colors.textSecondary}>{copyOf('firm.erasure.cancel.note')}</Text>
          <SecondaryButton
            testID="erasure-cancel"
            label={copyOf('firm.erasure.cancel.go')}
            disabled={moves.busy}
            onPress={() => {
              moves.run({ kind: 'cancel', id: erasure.id });
            }}
          />
        </>
      ) : null}
    </Section>
  );
}

/** One request: its state, the second confirmation while it waits for one, the services and what stayed. */
export function ErasureState({
  erasure,
  name,
  askedBy,
  moves,
}: Readonly<{
  erasure: Erasure;
  name: string | undefined;
  askedBy: string;
  moves: ErasureMoves;
}>) {
  const asked = erasure.status === 'requested';
  const answered = ['waiting', 'started', 'completed'].includes(erasure.status);
  return (
    <>
      <Summary erasure={erasure} moves={moves} askedBy={askedBy} />
      {asked ? <Confirm erasure={erasure} name={name} moves={moves} /> : null}
      {answered ? <Services erasure={erasure} /> : null}
      <KeptList erasure={erasure} />
    </>
  );
}
