import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { Field, PrimaryButton, SecondaryButton, Text } from '../../../components/ui';
import { useCopy } from '../../../i18n/useCopy';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import { AckCheckbox } from '../../finish/components/AckCheckbox';
import type { AcceptBody } from '../api/proposalsApi';
import { canAccept, consumerAcceptance, earlyStartOk } from '../model/proposals';
import type { ConsumerBlock, PortalProposal } from '../model/proposalTypes';

const MAX_REASON = 500;

/** The reason of a refusal, and sending it. */
function Decline({
  busy,
  onDecline,
  onBack,
}: Readonly<{ busy: boolean; onDecline: (reason: string) => void; onBack: () => void }>) {
  const copyOf = useCopy();
  const [reason, setReason] = useState('');
  return (
    <View style={{ gap: space.md }}>
      <Field
        testID="decline-reason"
        label={copyOf('portal.proposals.reason')}
        value={reason}
        maxLength={MAX_REASON}
        multiline
        onChangeText={setReason}
      />
      <PrimaryButton
        testID="decline-send"
        label={copyOf('portal.proposals.declineSend')}
        disabled={busy || reason.trim() === ''}
        onPress={() => {
          onDecline(reason.trim());
        }}
      />
      <SecondaryButton
        testID="decline-back"
        label={copyOf('portal.proposals.back')}
        onPress={onBack}
      />
    </View>
  );
}

/** The two early-start ticks, unticked, with what happens without them; a lone tick says so. */
function EarlyStart({
  consumer,
  express,
  acknowledged,
  asked,
  onExpress,
  onAcknowledged,
}: Readonly<{
  consumer: ConsumerBlock;
  express: boolean;
  acknowledged: boolean;
  asked: boolean;
  onExpress: () => void;
  onAcknowledged: () => void;
}>) {
  const copyOf = useCopy();
  const colors = useColors();
  const { lang } = useI18n();
  const wrong = asked && !earlyStartOk(express, acknowledged);
  const error = copyOf('portal.consumer.bothOrNone');
  return (
    <View style={{ gap: space.sm }} testID="consumer-early">
      <Text variant="caption" color={colors.textSecondary} testID="consumer-early-note">
        {copyOf('portal.consumer.earlyNote', { days: String(consumer.withdrawalDays) })}
      </Text>
      <AckCheckbox
        testID="consumer-express"
        label={consumer.expressRequest[lang]}
        checked={express}
        onToggle={onExpress}
        {...(wrong && !express ? { error } : {})}
      />
      <AckCheckbox
        testID="consumer-acknowledge"
        label={consumer.withdrawalAcknowledgement[lang]}
        checked={acknowledged}
        onToggle={onAcknowledged}
        {...(wrong && !acknowledged ? { error } : {})}
      />
    </View>
  );
}

/** The state of the acceptance form; a new text of the proposal or of the information remounts it unticked. */
function useAcceptForm(proposal: PortalProposal, onAccept: (body: AcceptBody) => void) {
  const [name, setName] = useState('');
  const [consent, setConsent] = useState(false);
  const [express, setExpress] = useState(false);
  const [acknowledged, setAcknowledged] = useState(false);
  const [asked, setAsked] = useState(false);
  const { consumer, contentHash = '' } = proposal;
  const submit = useCallback(() => {
    setAsked(true);
    if (consumer && !earlyStartOk(express, acknowledged)) return;
    onAccept({
      consent,
      signerName: name.trim(),
      contentHash,
      ...(consumer ? consumerAcceptance(consumer, express) : {}),
    });
  }, [name, consent, express, acknowledged, consumer, contentHash, onAccept]);
  return {
    name,
    setName,
    consent,
    setConsent,
    express,
    setExpress,
    acknowledged,
    setAcknowledged,
    asked,
    submit,
  };
}

/**
 * The accept and decline forms of an open proposal: the tick, the name typed, and for a private person the information
 * in full above the order button (V44).
 */
export function Respond({
  proposal,
  busy,
  onAccept,
  onDecline,
}: Readonly<{
  proposal: PortalProposal;
  busy: boolean;
  onAccept: (body: AcceptBody) => void;
  onDecline: (reason: string) => void;
}>) {
  const copyOf = useCopy();
  const { lang } = useI18n();
  const [declining, setDeclining] = useState(false);
  const form = useAcceptForm(proposal, onAccept);
  const { consumer } = proposal;
  if (declining) {
    return (
      <Decline
        busy={busy}
        onDecline={onDecline}
        onBack={() => {
          setDeclining(false);
        }}
      />
    );
  }
  return (
    <View style={{ gap: space.md }}>
      {consumer ? <Text testID="consumer-text">{consumer.text[lang]}</Text> : null}
      <Field
        testID="signer-name"
        label={copyOf('portal.proposals.signerName')}
        hint={copyOf('portal.proposals.signerHint')}
        value={form.name}
        maxLength={120}
        autoComplete="name"
        onChangeText={form.setName}
      />
      <AckCheckbox
        testID="consent"
        label={copyOf('portal.proposals.consent')}
        checked={form.consent}
        onToggle={() => {
          form.setConsent(!form.consent);
        }}
      />
      {consumer ? (
        <EarlyStart
          consumer={consumer}
          express={form.express}
          acknowledged={form.acknowledged}
          asked={form.asked}
          onExpress={() => {
            form.setExpress(!form.express);
          }}
          onAcknowledged={() => {
            form.setAcknowledged(!form.acknowledged);
          }}
        />
      ) : null}
      <PrimaryButton
        testID="accept"
        label={copyOf(consumer ? 'portal.consumer.order' : 'portal.proposals.accept')}
        disabled={busy || !canAccept(form.name, form.consent, proposal.contentHash)}
        onPress={form.submit}
      />
      <SecondaryButton
        testID="decline"
        label={copyOf('portal.proposals.decline')}
        onPress={() => {
          setDeclining(true);
        }}
      />
    </View>
  );
}
