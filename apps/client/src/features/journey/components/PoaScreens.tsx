import { Redirect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { Card, Field, PrimaryButton, Tap, Text } from '../../../components/ui';
import { errorCodeOf } from '../../../api/query/apiError';
import { useLoad } from '../../../api/query/useLoad';
import { formatDate } from '../../../i18n/dates';
import { useCopy } from '../../../i18n/useCopy';
import { toHref } from '../../../platform';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import { AckCheckbox } from '../../finish/components/AckCheckbox';
import { useFlag } from '../../flags/useFlag';
import { FirmFrame, LoadGate } from '../../firm/components/FirmParts';
import { usePortal } from '../../portal';
import { useJourneyApi, type PortalPoa } from '../api/journeyApi';
import { POAS_PATH, canSignPoa, isOpen, poaProblemKey } from '../model/journey';

const poaTitle = (copyOf: (key: string) => string, poa: PortalPoa) =>
  [copyOf(`portal.poa.scope.${poa.scope}`), copyOf(`portal.poa.holder.${poa.holderKind}`)].join(
    ' - ',
  );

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
                      <Text variant="label">{copyOf(`portal.poa.status.${poa.status}`)}</Text>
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

/** The tick, the name typed as the signature and the button; the tick starts unticked. */
function SignForm({
  poa,
  busy,
  onSign,
}: Readonly<{ poa: PortalPoa; busy: boolean; onSign: (name: string) => void }>) {
  const copyOf = useCopy();
  const [name, setName] = useState('');
  const [consent, setConsent] = useState(false);
  return (
    <View style={{ gap: space.md }} testID="poa-form">
      <Field
        testID="poa-signer-name"
        label={copyOf('portal.poa.signerName')}
        hint={copyOf('portal.poa.signerHint')}
        value={name}
        maxLength={120}
        autoComplete="name"
        onChangeText={setName}
      />
      <AckCheckbox
        testID="poa-consent"
        label={copyOf('portal.poa.consent')}
        checked={consent}
        onToggle={() => {
          setConsent(!consent);
        }}
      />
      <PrimaryButton
        testID="poa-sign"
        label={copyOf('portal.poa.sign')}
        disabled={busy || !canSignPoa(name, consent, poa.contentHash)}
        onPress={() => {
          onSign(name.trim());
        }}
      />
    </View>
  );
}

/** What she sees once it is signed: the name and the day. */
function Signed({ poa }: Readonly<{ poa: PortalPoa }>) {
  const copyOf = useCopy();
  const { lang } = useI18n();
  return (
    <Text testID="poa-signed" aria-live="polite">
      {copyOf('portal.poa.signedBy', {
        name: poa.signerName ?? '',
        date: poa.acceptedAt ? formatDate(poa.acceptedAt, lang) : '',
      })}
    </Text>
  );
}

function PoaDetail({
  poa,
  onChanged,
  onReload,
}: Readonly<{ poa: PortalPoa; onChanged: (poa: PortalPoa) => void; onReload: () => void }>) {
  const copyOf = useCopy();
  const colors = useColors();
  const api = useJourneyApi();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const sign = useCallback(
    async (signerName: string) => {
      setBusy(true);
      setProblem(null);
      try {
        onChanged(
          await api.signPoa(poa.id, { consent: true, signerName, contentHash: poa.contentHash }),
        );
      } catch (e) {
        setProblem(errorCodeOf(e));
      } finally {
        setBusy(false);
      }
    },
    [api, poa, onChanged],
  );
  const failure = poaProblemKey(problem);
  return (
    <View style={{ gap: space.lg }} testID="poa-detail">
      <Text variant="title" accessibilityRole="header" aria-level={2}>
        {poaTitle(copyOf, poa)}
      </Text>
      <Text variant="label" testID="poa-status">
        {copyOf(`portal.poa.status.${poa.status}`)}
      </Text>
      <Text>{copyOf('portal.poa.explain')}</Text>
      {failure ? (
        <View style={{ gap: space.sm }}>
          <Text testID="poa-problem" color={colors.error} accessibilityRole="alert">
            {copyOf(failure)}
          </Text>
          {problem === 'content_changed' ? (
            <PrimaryButton
              testID="poa-reload"
              label={copyOf('portal.poa.reload')}
              onPress={onReload}
            />
          ) : null}
        </View>
      ) : null}
      {isOpen(poa) ? (
        <SignForm poa={poa} busy={busy} onSign={(name) => void sign(name)} />
      ) : (
        <Signed poa={poa} />
      )}
    </View>
  );
}

/** One power of attorney: what it covers, who holds it, and signing it online with a typed name. */
export function PoaScreen({ id }: Readonly<{ id: string }>) {
  const on = useFlag('portal.journey');
  const api = useJourneyApi();
  const { client } = usePortal();
  const copyOf = useCopy();
  const { state, reload } = useLoad(() => api.poas(client), `${client ?? ''}|${id}`);
  const [signed, setSigned] = useState<PortalPoa | null>(null);
  const reread = useCallback(() => {
    setSigned(null);
    reload();
  }, [reload]);
  if (!on) return <Redirect href={toHref('/portal')} />;
  return (
    <FirmFrame scroll title={copyOf('portal.poa.title')}>
      <LoadGate load={state} onRetry={reload}>
        {(page) => {
          const poa = signed ?? page.items.find((p) => p.id === id);
          return poa ? (
            <PoaDetail poa={poa} onChanged={setSigned} onReload={reread} />
          ) : (
            <Text testID="poa-missing">{copyOf('portal.poa.missing')}</Text>
          );
        }}
      </LoadGate>
    </FirmFrame>
  );
}
