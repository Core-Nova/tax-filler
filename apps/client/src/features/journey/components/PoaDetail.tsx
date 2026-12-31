import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { errorCodeOf } from '../../../api/query/apiError';
import { Field, PrimaryButton, SecondaryButton, Text } from '../../../components/ui';
import { formatDate } from '../../../i18n/dates';
import { useCopy } from '../../../i18n/useCopy';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import { saveTextFile } from '../../account';
import { AckCheckbox } from '../../finish/components/AckCheckbox';
import { useJourneyApi, type PortalPoa } from '../api/journeyApi';
import { canApprovePoa, isOpen, poaProblemKey, poaStatusKey } from '../model/journey';

export const poaTitle = (copyOf: (key: string) => string, poa: PortalPoa) =>
  [copyOf(`portal.poa.scope.${poa.scope}`), copyOf(`portal.poa.holder.${poa.holderKind}`)].join(
    ' - ',
  );

/** The whole text in the app's language, as it was sent: parties, authority, capabilities, term and withdrawal. */
function FullText({ poa }: Readonly<{ poa: PortalPoa }>) {
  const copyOf = useCopy();
  const colors = useColors();
  const { lang } = useI18n();
  if (!poa.text) return <Text testID="poa-text-missing">{copyOf('portal.poa.textMissing')}</Text>;
  return (
    <View style={{ gap: space.sm }}>
      {lang === poa.text.governs ? null : (
        <Text variant="caption" color={colors.textSecondary} testID="poa-governs">
          {copyOf('portal.poa.governs')}
        </Text>
      )}
      <Text testID="poa-text">{poa.text[lang]}</Text>
    </View>
  );
}

/** The tick (unticked), the typed name, the button and the line that this is not a signature. */
function ApproveForm({
  poa,
  busy,
  onApprove,
}: Readonly<{ poa: PortalPoa; busy: boolean; onApprove: (name: string) => void }>) {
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
      <Text testID="poa-note">{copyOf('portal.poa.note')}</Text>
      <PrimaryButton
        testID="poa-approve"
        label={copyOf('portal.poa.approve')}
        disabled={busy || !canApprovePoa(name, consent, poa.contentHash)}
        onPress={() => {
          onApprove(name.trim());
        }}
      />
    </View>
  );
}

/** Saving her copy of the text she approved. */
function SaveCopy({ id }: Readonly<{ id: string }>) {
  const copyOf = useCopy();
  const colors = useColors();
  const api = useJourneyApi();
  const [failed, setFailed] = useState(false);
  const save = useCallback(async () => {
    setFailed(false);
    try {
      const copy = await api.poaCopy(id);
      await saveTextFile(copy.fileName, copy.document, copy.mediaType);
    } catch {
      setFailed(true);
    }
  }, [api, id]);
  return (
    <View style={{ gap: space.sm }}>
      <SecondaryButton
        testID="poa-copy"
        label={copyOf('portal.poa.copy')}
        onPress={() => void save()}
      />
      {failed ? (
        <Text color={colors.error} accessibilityRole="alert" testID="poa-copy-failed">
          {copyOf('portal.poa.copyFailed')}
        </Text>
      ) : null}
    </View>
  );
}

/** What was approved, when and by whom; an older approval says that the text was not kept. */
function Approved({ poa }: Readonly<{ poa: PortalPoa }>) {
  const copyOf = useCopy();
  const { lang } = useI18n();
  const { approval, withdrawnAt } = poa;
  return (
    <View style={{ gap: space.sm }}>
      {approval ? (
        <Text testID="poa-approved" aria-live="polite">
          {copyOf('portal.poa.approvedBy', {
            name: approval.signerName,
            date: formatDate(approval.approvedAt, lang),
          })}
        </Text>
      ) : null}
      {approval && !approval.withFullText ? (
        <Text testID="poa-no-full-text">{copyOf('portal.poa.noFullText')}</Text>
      ) : null}
      {approval && !approval.current ? (
        <Text testID="poa-outdated">{copyOf('portal.poa.outdated')}</Text>
      ) : null}
      {withdrawnAt ? (
        <Text testID="poa-withdrawn">
          {copyOf('portal.poa.withdrawnOn', { date: formatDate(withdrawnAt, lang) })}
        </Text>
      ) : null}
      {approval?.withFullText ? <SaveCopy id={poa.id} /> : null}
    </View>
  );
}

/** Withdrawing, after saying what it means; no reason is asked. */
function Withdraw({ busy, onWithdraw }: Readonly<{ busy: boolean; onWithdraw: () => void }>) {
  const copyOf = useCopy();
  const [asking, setAsking] = useState(false);
  if (!asking) {
    return (
      <SecondaryButton
        testID="poa-withdraw"
        label={copyOf('portal.poa.withdraw')}
        onPress={() => {
          setAsking(true);
        }}
      />
    );
  }
  return (
    <View style={{ gap: space.sm }} testID="poa-withdraw-confirm">
      <Text>{copyOf('portal.poa.withdrawConfirm')}</Text>
      <PrimaryButton
        testID="poa-withdraw-yes"
        label={copyOf('portal.poa.withdrawYes')}
        disabled={busy}
        onPress={onWithdraw}
      />
      <SecondaryButton
        testID="poa-withdraw-no"
        label={copyOf('portal.poa.withdrawNo')}
        onPress={() => {
          setAsking(false);
        }}
      />
    </View>
  );
}

/** Sends the approval or the withdrawal; after `content_changed` the text is read again. */
function usePoaMoves(poa: PortalPoa, onChanged: (poa: PortalPoa) => void, onReload: () => void) {
  const api = useJourneyApi();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const run = useCallback(
    async (move: () => Promise<PortalPoa>) => {
      setBusy(true);
      setProblem(null);
      try {
        onChanged(await move());
      } catch (e) {
        const code = errorCodeOf(e);
        setProblem(code);
        if (code === 'content_changed') onReload();
      } finally {
        setBusy(false);
      }
    },
    [onChanged, onReload],
  );
  const approve = useCallback(
    (signerName: string) => {
      const contentHash = poa.contentHash ?? '';
      void run(() => api.approvePoa(poa.id, { consent: true, signerName, contentHash }));
    },
    [api, poa, run],
  );
  const withdraw = useCallback(() => {
    void run(() => api.withdrawPoa(poa.id));
  }, [api, poa.id, run]);
  return { busy, problem, approve, withdraw };
}

export function PoaDetail({
  poa,
  onChanged,
  onReload,
}: Readonly<{ poa: PortalPoa; onChanged: (poa: PortalPoa) => void; onReload: () => void }>) {
  const copyOf = useCopy();
  const colors = useColors();
  const moves = usePoaMoves(poa, onChanged, onReload);
  const failure = poaProblemKey(moves.problem);
  return (
    <View style={{ gap: space.lg }} testID="poa-detail">
      <Text variant="title" accessibilityRole="header" aria-level={2}>
        {poaTitle(copyOf, poa)}
      </Text>
      <Text variant="label" testID="poa-status">
        {copyOf(poaStatusKey(poa))}
      </Text>
      <FullText poa={poa} />
      {failure ? (
        <Text testID="poa-problem" color={colors.error} accessibilityRole="alert">
          {copyOf(failure)}
        </Text>
      ) : null}
      {isOpen(poa) ? (
        // a new text is a new form: the tick and the name start empty again
        <ApproveForm
          key={poa.contentHash ?? ''}
          poa={poa}
          busy={moves.busy}
          onApprove={moves.approve}
        />
      ) : null}
      <Approved poa={poa} />
      {poa.canWithdraw ? <Withdraw busy={moves.busy} onWithdraw={moves.withdraw} /> : null}
    </View>
  );
}
