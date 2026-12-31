import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { Field, PrimaryButton, SecondaryButton, Text } from '../../../components/ui';
import { formatDate } from '../../../i18n/dates';
import { useCopy } from '../../../i18n/useCopy';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import { saveTextFile } from '../../account';
import { formatMoney } from '../../finish';
import { useProposalsApi } from '../api/proposalsApi';
import type { ConsumerBlock, ConsumerContractCopy } from '../model/proposalTypes';

type Contract = NonNullable<ConsumerBlock['contract']>;
type Withdraw = (body: { statementVersion: string; consumerName: string }) => void;

/** The confirmation of the contract, to read on the screen and to save. */
function Confirmation({ id }: Readonly<{ id: string }>) {
  const copyOf = useCopy();
  const colors = useColors();
  const api = useProposalsApi();
  const [copy, setCopy] = useState<ConsumerContractCopy | null>(null);
  const [failed, setFailed] = useState(false);
  const open = useCallback(async () => {
    setFailed(false);
    try {
      setCopy(await api.contractCopy(id));
    } catch {
      setFailed(true);
    }
  }, [api, id]);
  return (
    <View style={{ gap: space.sm }}>
      {copy ? (
        <>
          <Text testID="contract-document">{copy.document}</Text>
          <SecondaryButton
            testID="contract-save"
            label={copyOf('portal.consumer.save')}
            onPress={() => void saveTextFile(copy.fileName, copy.document, copy.mediaType)}
          />
        </>
      ) : (
        <SecondaryButton
          testID="contract-read"
          label={copyOf('portal.consumer.read')}
          onPress={() => void open()}
        />
      )}
      {failed ? (
        <Text color={colors.error} accessibilityRole="alert" testID="contract-failed">
          {copyOf('portal.consumer.readFailed')}
        </Text>
      ) : null}
    </View>
  );
}

/** "Withdraw from the contract here", then the statement and the name, then the confirmation (two steps, чл. 52а). */
function WithdrawForm({
  consumer,
  busy,
  onWithdraw,
}: Readonly<{ consumer: ConsumerBlock; busy: boolean; onWithdraw: Withdraw }>) {
  const copyOf = useCopy();
  const { lang } = useI18n();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  if (!open) {
    return (
      <SecondaryButton
        testID="withdraw-start"
        label={copyOf('portal.consumer.withdrawStart')}
        onPress={() => {
          setOpen(true);
        }}
      />
    );
  }
  return (
    <View style={{ gap: space.md }} testID="withdraw-form">
      <Text testID="withdraw-statement">{consumer.withdrawalStatement[lang]}</Text>
      <Field
        testID="withdraw-name"
        label={copyOf('portal.consumer.name')}
        value={name}
        maxLength={120}
        autoComplete="name"
        onChangeText={setName}
      />
      <PrimaryButton
        testID="withdraw-confirm"
        label={copyOf('portal.consumer.withdrawConfirm')}
        disabled={busy || name.trim() === ''}
        onPress={() => {
          onWithdraw({
            statementVersion: consumer.withdrawalStatement.version,
            consumerName: name.trim(),
          });
        }}
      />
      <SecondaryButton
        testID="withdraw-back"
        label={copyOf('portal.proposals.back')}
        onPress={() => {
          setOpen(false);
        }}
      />
    </View>
  );
}

/** The receipt of the withdrawal: when, what is owed and by when the rest is paid back. */
function Receipt({ withdrawal }: Readonly<{ withdrawal: NonNullable<Contract['withdrawal']> }>) {
  const copyOf = useCopy();
  const { lang } = useI18n();
  return (
    <View style={{ gap: space.xs }} testID="withdraw-receipt" aria-live="polite">
      <Text variant="answer">{copyOf('portal.consumer.receipt')}</Text>
      <Text>
        {copyOf('portal.consumer.receivedAt', {
          date: formatDate(withdrawal.receivedAt, lang),
          name: withdrawal.consumerName,
        })}
      </Text>
      {withdrawal.payable ? (
        <Text>
          {copyOf('portal.consumer.payable', {
            amount: formatMoney(withdrawal.payable.amount, withdrawal.payable.currency, lang),
          })}
        </Text>
      ) : null}
      {withdrawal.notOwed ? (
        <Text>
          {copyOf('portal.consumer.notOwed', {
            amount: formatMoney(withdrawal.notOwed.amount, withdrawal.notOwed.currency, lang),
          })}
        </Text>
      ) : null}
      {withdrawal.settled ? null : (
        <Text testID="withdraw-unsettled">{copyOf('portal.consumer.unsettled')}</Text>
      )}
      <Text testID="withdraw-refund-by">
        {copyOf('portal.consumer.refundBy', { date: formatDate(withdrawal.refundBy, lang) })}
      </Text>
    </View>
  );
}

/** V44: a private person's contract: the last day, the confirmation, the withdrawal and its receipt. */
export function ConsumerContractPanel({
  id,
  consumer,
  contract,
  busy,
  onWithdraw,
}: Readonly<{
  id: string;
  consumer: ConsumerBlock;
  contract: Contract;
  busy: boolean;
  onWithdraw: Withdraw;
}>) {
  const copyOf = useCopy();
  const { lang } = useI18n();
  return (
    <View style={{ gap: space.md }} testID="consumer-contract">
      <Text variant="title" accessibilityRole="header" aria-level={2}>
        {copyOf('portal.consumer.contractTitle')}
      </Text>
      <Text testID="consumer-last-day">
        {copyOf('portal.consumer.lastDay', { date: formatDate(contract.lastDay, lang) })}
      </Text>
      {contract.withdrawal ? null : (
        <Text testID="consumer-start">
          {contract.started
            ? copyOf('portal.consumer.started')
            : copyOf('portal.consumer.startsAt', { date: formatDate(contract.startsAt, lang) })}
        </Text>
      )}
      <Confirmation id={id} />
      {contract.withdrawal ? <Receipt withdrawal={contract.withdrawal} /> : null}
      {contract.canWithdraw ? (
        <WithdrawForm consumer={consumer} busy={busy} onWithdraw={onWithdraw} />
      ) : null}
    </View>
  );
}
