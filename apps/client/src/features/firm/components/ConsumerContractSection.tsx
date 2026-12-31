import type { BffFirmApi } from '@taxfiller/api-types';
import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { ApiError } from '../../../api/client';
import { useLoad } from '../../../api/query/useLoad';
import { Field, PrimaryButton, Text } from '../../../components/ui';
import { formatDate } from '../../../i18n/dates';
import { useCopy } from '../../../i18n/useCopy';
import { useAuth, useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import { formatMoney } from '../../finish';
import { settlementLines, unsettled } from '../model/consumerSettlement';
import { Section } from './FileParts';

type Schemas = BffFirmApi.components['schemas'];
type Block = Schemas['ConsumerBlock'];
type Withdrawal = Schemas['ConsumerWithdrawal'];

const path = (id: string) => `/api/firm/v1/proposals/${encodeURIComponent(id)}/consumer-contract`;

/** One percentage for each single piece of work, said once. */
function Settle({
  id,
  withdrawal,
  onDone,
}: Readonly<{ id: string; withdrawal: Withdrawal; onDone: () => void }>) {
  const copyOf = useCopy();
  const colors = useColors();
  const { api } = useAuth();
  const [typed, setTyped] = useState<Record<number, string>>({});
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const open = unsettled(withdrawal.lines);
  const send = useCallback(async () => {
    const lines = settlementLines(open, typed);
    if (!lines) {
      setProblem('settleInvalid');
      return;
    }
    setBusy(true);
    setProblem(null);
    try {
      await api.request('POST', `${path(id)}/settlement`, { lines }, { retries: 0 });
      onDone();
    } catch (e) {
      setProblem(e instanceof ApiError && e.code === 'already_settled' ? e.code : 'failed');
    } finally {
      setBusy(false);
    }
  }, [api, id, open, typed, onDone]);
  if (open.length === 0) return null;
  return (
    <View style={{ gap: space.sm }} testID="consumer-settle">
      <Text variant="caption">{copyOf('firm.consumer.settleNote')}</Text>
      {open.map((index) => (
        <Field
          key={index}
          testID={`consumer-percent-${String(index)}`}
          label={copyOf('firm.consumer.percent', { line: String(index + 1) })}
          value={typed[index] ?? ''}
          inputMode="decimal"
          onChangeText={(value) => {
            setTyped((prev) => ({ ...prev, [index]: value }));
          }}
        />
      ))}
      {problem ? (
        <Text color={colors.error} accessibilityRole="alert" testID="consumer-settle-problem">
          {copyOf(`firm.consumer.${problem}`)}
        </Text>
      ) : null}
      <PrimaryButton
        testID="consumer-settle-send"
        label={copyOf('firm.consumer.settle')}
        loading={busy}
        onPress={() => void send()}
      />
    </View>
  );
}

function Receipt({ withdrawal }: Readonly<{ withdrawal: Withdrawal }>) {
  const copyOf = useCopy();
  const { lang } = useI18n();
  return (
    <View style={{ gap: space.xs }} testID="consumer-receipt">
      <Text>
        {copyOf('firm.consumer.withdrawn', {
          date: formatDate(withdrawal.receivedAt, lang),
        })}
      </Text>
      {withdrawal.payable ? (
        <Text>
          {copyOf('firm.consumer.payable', {
            amount: formatMoney(withdrawal.payable.amount, withdrawal.payable.currency, lang),
          })}
        </Text>
      ) : null}
      {withdrawal.notOwed ? (
        <Text>
          {copyOf('firm.consumer.notOwed', {
            amount: formatMoney(withdrawal.notOwed.amount, withdrawal.notOwed.currency, lang),
          })}
        </Text>
      ) : null}
      <Text>
        {copyOf('firm.consumer.refundBy', { date: formatDate(withdrawal.refundBy, lang) })}
      </Text>
    </View>
  );
}

/** V44: a private person's contract made from this proposal; nothing for any other proposal (404). */
export function ConsumerContractSection({ id }: Readonly<{ id: string }>) {
  const copyOf = useCopy();
  const { lang } = useI18n();
  const { api } = useAuth();
  const { state, reload } = useLoad(
    () => api.request<Block>('GET', path(id), undefined, { retries: 0 }),
    id,
  );
  const contract = state.status === 'ready' ? state.data.contract : null;
  if (!contract) return null;
  return (
    <Section id="consumer-contract" title={copyOf('firm.consumer.title')}>
      <Text testID="consumer-last-day">
        {copyOf('firm.consumer.lastDay', { date: formatDate(contract.lastDay, lang) })}
      </Text>
      <Text>
        {contract.earlyStart
          ? copyOf('firm.consumer.early')
          : copyOf('firm.consumer.wait', { date: formatDate(contract.startsAt, lang) })}
      </Text>
      {contract.withdrawal ? (
        <>
          <Receipt withdrawal={contract.withdrawal} />
          <Settle id={id} withdrawal={contract.withdrawal} onDone={reload} />
        </>
      ) : null}
    </Section>
  );
}
