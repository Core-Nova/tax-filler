import { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import { Card, Field, Text } from '../../../components/ui';
import { useColors } from '../../../providers';
import { space } from '../../../theme/tokens';
import { useCopy } from '../../../i18n/useCopy';
import { useFirm } from '../hooks/FirmProvider';
import { type MailboxChoice, useFirmMail } from '../hooks/useFirmMail';
import {
  type FirmMailForm,
  type FirmMailInput,
  type FirmMailSettings,
  formOf,
  formProblems,
  inputOf,
} from '../model/firmMail';
import { can } from '../model/more';
import { ChipButton } from './FirmParts';

/** The DNS records of the custom domain: what to add where, and what the last check found. */
function DomainRecords({ settings }: { settings: FirmMailSettings }) {
  const copyOf = useCopy();
  const colors = useColors();
  if (!settings.customDomain || settings.records.length === 0) return null;
  return (
    <View style={{ gap: space.xs }} testID="firm-mail-records">
      <Text variant="label">
        {copyOf('firm.mail.records', { domain: settings.customDomain })} ·{' '}
        {copyOf(`firm.mail.status.${settings.domainStatus}`)}
      </Text>
      {settings.records.map((r) => (
        <View key={r.purpose} style={{ gap: 2 }} testID={`firm-mail-record-${r.purpose}`}>
          <Text variant="caption">
            {copyOf(`firm.mail.record.${r.purpose}`)} ({r.type}) ·{' '}
            {copyOf(
              r.found === null
                ? 'firm.mail.unchecked'
                : r.found
                  ? 'firm.mail.found'
                  : 'firm.mail.missing',
            )}
          </Text>
          <Text variant="caption" color={colors.textSecondary}>
            {r.name}
          </Text>
          <Text variant="caption" color={colors.textSecondary}>
            {r.value}
          </Text>
        </View>
      ))}
    </View>
  );
}

/** The form of a member who manages the firm: address, sender name, mailbox and own domain. */
function FirmMailFormView({
  initial,
  mailboxes,
  busy,
  onSave,
}: {
  initial: FirmMailForm;
  mailboxes: MailboxChoice[];
  busy: boolean;
  onSave: (input: FirmMailInput) => void;
}) {
  const copyOf = useCopy();
  const colors = useColors();
  const [form, setForm] = useState(initial);
  useEffect(() => setForm(initial), [initial]);
  const set = useCallback(
    (change: Partial<FirmMailForm>) => setForm((f) => ({ ...f, ...change })),
    [],
  );
  const problems = formProblems(form);
  const [tried, setTried] = useState(false);
  return (
    <View style={{ gap: space.sm }}>
      <Field
        testID="firm-mail-local"
        label={copyOf('firm.mail.localPart')}
        hint={copyOf('firm.mail.localPartHint')}
        value={form.localPart}
        onChangeText={(localPart) => set({ localPart })}
        autoCapitalize="none"
        maxLength={40}
      />
      <Field
        testID="firm-mail-name"
        label={copyOf('firm.mail.displayName')}
        hint={copyOf('firm.mail.displayNameHint')}
        value={form.displayName}
        onChangeText={(displayName) => set({ displayName })}
        maxLength={80}
      />
      <Text variant="label" nativeID="firm-mail-mailbox-label">
        {copyOf('firm.mail.mailbox')}
      </Text>
      {mailboxes.length === 0 ? (
        <Text variant="caption" color={colors.textSecondary}>
          {copyOf('firm.mail.noMailbox')}
        </Text>
      ) : (
        <View
          style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}
          accessibilityRole="radiogroup"
          aria-labelledby="firm-mail-mailbox-label"
        >
          {mailboxes.map((m) => (
            <ChipButton
              key={m.id}
              testID={`firm-mail-mailbox-${m.id}`}
              label={m.address}
              selected={form.mailboxId === m.id}
              disabled={busy}
              onPress={() => set({ mailboxId: m.id })}
            />
          ))}
        </View>
      )}
      <Field
        testID="firm-mail-domain"
        label={copyOf('firm.mail.customDomain')}
        hint={copyOf('firm.mail.customDomainHint')}
        value={form.customDomain}
        onChangeText={(customDomain) => set({ customDomain })}
        autoCapitalize="none"
        maxLength={253}
      />
      {form.customDomain.trim() ? (
        <Field
          testID="firm-mail-domain-local"
          label={copyOf('firm.mail.customLocalPart')}
          value={form.customLocalPart}
          onChangeText={(customLocalPart) => set({ customLocalPart })}
          autoCapitalize="none"
          maxLength={64}
        />
      ) : null}
      {tried && problems.length > 0 ? (
        <Text color={colors.error} accessibilityRole="alert" testID="firm-mail-invalid">
          {copyOf('firm.mail.invalid', { fields: problems.join(', ') })}
        </Text>
      ) : null}
      <ChipButton
        testID="firm-mail-save"
        label={copyOf('firm.mail.save')}
        disabled={busy}
        onPress={() => {
          setTried(true);
          if (problems.length === 0) onSave(inputOf(form));
        }}
      />
    </View>
  );
}

/**
 * AF14: the firm's e-mail address and own domain, in the More tab's firm settings. Hidden while `firm.mail` is off.
 * Every member sees the address; those who manage the firm set it and check the domain's DNS records.
 */
export function FirmMailCard() {
  const { me } = useFirm();
  const manage = can(me, 'firm.manage');
  const mail = useFirmMail(manage);
  const copyOf = useCopy();
  const colors = useColors();
  const settings = mail.settings;
  const [initial, setInitial] = useState(() => formOf(settings));
  useEffect(() => setInitial(formOf(settings)), [settings]);
  if (!settings) return null;
  return (
    <Card>
      <View style={{ gap: space.sm }} testID="firm-mail">
        <Text variant="answer" accessibilityRole="header" aria-level={2}>
          {copyOf('firm.mail.title')}
        </Text>
        <Text variant="caption" color={colors.textSecondary}>
          {copyOf('firm.mail.intro')}
        </Text>
        {settings.configured && settings.address ? (
          <>
            <Text testID="firm-mail-address">
              {copyOf('firm.mail.address', { address: settings.address })}
            </Text>
            <Text testID="firm-mail-from">
              {copyOf('firm.mail.from', { address: settings.fromAddress ?? settings.address })}
            </Text>
          </>
        ) : (
          <Text testID="firm-mail-not-set">{copyOf('firm.mail.notSet')}</Text>
        )}
        <DomainRecords settings={settings} />
        {manage ? (
          <FirmMailFormView
            initial={initial}
            mailboxes={mail.mailboxes}
            busy={mail.busy}
            onSave={mail.save}
          />
        ) : null}
        {manage && settings.customDomain ? (
          <ChipButton
            testID="firm-mail-verify"
            label={copyOf('firm.mail.verify')}
            disabled={mail.busy}
            onPress={mail.verify}
          />
        ) : null}
        {mail.problem ? (
          <Text color={colors.error} accessibilityRole="alert" testID="firm-mail-problem">
            {copyOf(
              mail.problem === 'duplicate'
                ? 'firm.mail.problem.duplicate'
                : 'firm.mail.problem.failed',
            )}
          </Text>
        ) : null}
      </View>
    </Card>
  );
}
