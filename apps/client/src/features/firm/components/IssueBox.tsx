import type { InvoiceData, RecordAction, RecordEnvelope } from '@taxfiller/api-types';
import { useState } from 'react';
import { View } from 'react-native';
import { Field, PrimaryButton, Text } from '../../../components/ui';
import { sofiaDay } from '../../../i18n/dates';
import { useCopy } from '../../../i18n/useCopy';
import { useLoad } from '../../../api/query/useLoad';
import { useColors } from '../../../providers';
import { space } from '../../../theme/tokens';
import type { FirmApi } from '../api/firmApi';
import { useFirm } from '../hooks/FirmProvider';
import { useBillingSettings } from '../hooks/useBillingSettings';
import { useInvoiceCall } from '../hooks/useInvoiceCall';
import {
  type PartyForm,
  asksTaxEventDate,
  dataOf,
  isDay,
  linesWithoutGround,
  partyBody,
  partyForm,
  partyFromEntity,
  withGrounds,
} from '../model/invoiceDocs';
import { titleOf } from '../model/rows';
import { Caption, ChoiceRow } from './FileParts';
import { ChipButton } from './FirmParts';
import { PartyFields } from './PartyFields';
import { RefusalLine } from './RefusalLine';

/** The companies and people the draft may be to: its entity, else every entity of its client group. */
function useRecipientChoices(record: RecordEnvelope) {
  const { api } = useFirm();
  const { clientId, entityId } = dataOf(record);
  const load = useLoad(
    async () => {
      if (entityId) return [await api.get('entities', entityId)];
      return clientId ? (await api.list('entities', { client: clientId, limit: 50 })).items : [];
    },
    `${clientId ?? ''}:${entityId ?? ''}`,
  );
  return load.state.status === 'ready' ? load.state.data : [];
}

const onlyOne = (entities: RecordEnvelope[]) => (entities.length === 1 ? entities[0] : undefined);

/** The draft's own details, else the chosen company's or person's, else empty. */
function prefill(stated: InvoiceData['recipient'], source: RecordEnvelope | undefined) {
  if (stated) return partyForm(stated);
  return source ? partyFromEntity(source) : partyForm(undefined);
}

/** Writes the grounds typed for lines at 0% on the draft, then issues the version that holds them. */
async function issueDraft(
  api: FirmApi,
  record: RecordEnvelope,
  lines: ReturnType<typeof withGrounds> | null,
  issue: { to: string | undefined; input: Record<string, unknown> },
) {
  const current = lines ? await api.edit('invoices', record.id, { lines }, record.version) : record;
  await api.transition('invoices', record.id, current.version, {
    to: issue.to ?? 'issued',
    input: issue.input,
  });
}

/** What the draft lacks and the issue needs: the client's details, the tax event date and grounds for no VAT. */
function IssueForm({
  record,
  action,
  onDone,
}: Readonly<{
  record: RecordEnvelope;
  action: RecordAction;
  onDone: () => void;
}>) {
  const copyOf = useCopy();
  const colors = useColors();
  const { api } = useFirm();
  const { settings } = useBillingSettings();
  const entities = useRecipientChoices(record);
  const data = dataOf(record);
  const [typed, setTyped] = useState<PartyForm | null>(null);
  const [chosen, setChosen] = useState('');
  const [date, setDate] = useState(data.taxEventDate ?? '');
  const [grounds, setGrounds] = useState<Record<number, string>>({});
  const [shown, setShown] = useState(false);
  const call = useInvoiceCall(onDone);

  const source = entities.find((e) => e.id === chosen) ?? onlyOne(entities);
  const party = typed ?? prefill(data.recipient, source);
  const dated =
    asksTaxEventDate(data, sofiaDay(new Date())) ||
    call.refusal?.key === 'firm.bill.refused.tax_event_date_required';
  // a firm outside VAT with a ground in its settings needs none on the line: billing-service writes its own
  const filled = settings?.vatRegistered === false && Boolean(settings.noVatReason);
  const silent = filled ? [] : linesWithoutGround(data.lines ?? []);
  const dateMissing = dated && !isDay(date);
  const groundMissing = silent.some((i) => !grounds[i]?.trim());

  return (
    <View style={{ gap: space.sm }} testID={`issue-form-${record.id}`}>
      <Caption text={copyOf('firm.bill.recipient')} />
      {!data.recipient && entities.length > 1 ? (
        <ChoiceRow
          id={`issue-from-${record.id}`}
          choices={entities.map((e) => ({ value: e.id, label: titleOf(e) }))}
          value={chosen}
          onChange={(id) => {
            setChosen(id);
            setTyped(null);
          }}
        />
      ) : null}
      <PartyFields id={`issue-${record.id}`} value={party} onChange={setTyped} person />
      {dated && (
        <Field
          testID={`issue-date-${record.id}`}
          label={copyOf('firm.bill.taxEventDate')}
          hint={copyOf('firm.bill.taxEventHint')}
          value={date}
          onChangeText={setDate}
          {...(shown && dateMissing ? { error: copyOf('firm.bill.dayInvalid') } : {})}
        />
      )}
      {silent.map((i) => (
        <Field
          key={i}
          testID={`issue-ground-${record.id}-${String(i)}`}
          label={copyOf('firm.bill.noVatReasonOfLine', { n: String(i + 1) })}
          hint={data.lines?.[i]?.description ?? ''}
          value={grounds[i] ?? ''}
          onChangeText={(text) => {
            setGrounds((g) => ({ ...g, [i]: text }));
          }}
          {...(shown && !grounds[i]?.trim() ? { error: copyOf('firm.bill.groundMissing') } : {})}
        />
      ))}
      <Text variant="caption" color={colors.textSecondary}>
        {copyOf('firm.bill.issueNote')}
      </Text>
      <PrimaryButton
        testID={`issue-save-${record.id}`}
        label={action.label ?? copyOf('firm.bill.issue')}
        loading={call.busy}
        onPress={() => {
          setShown(true);
          if (dateMissing || groundMissing) return;
          const input = {
            recipient: partyBody(party),
            ...(dated ? { taxEventDate: date } : {}),
          };
          const edited = silent.length ? withGrounds(data.lines ?? [], grounds) : null;
          void call.run(() => issueDraft(api, record, edited, { to: action.to, input }));
        }}
      />
      <RefusalLine refusal={call.refusal} onReload={onDone} testID={`issue-refused-${record.id}`} />
    </View>
  );
}

/** Issuing a draft: a button that opens the form, shown while the server offers the move. */
export function IssueBox({
  record,
  onDone,
}: Readonly<{ record: RecordEnvelope; onDone: () => void }>) {
  const copyOf = useCopy();
  const [open, setOpen] = useState(false);
  const action = record.actions.find((a) => a.key === 'issue');
  if (!action) return null;
  return (
    <View style={{ gap: space.sm }} testID={`issue-${record.id}`}>
      <View style={{ flexDirection: 'row' }}>
        <ChipButton
          testID={`issue-toggle-${record.id}`}
          label={action.label ?? copyOf('firm.bill.issue')}
          selected={open}
          onPress={() => {
            setOpen((o) => !o);
          }}
        />
      </View>
      {open ? <IssueForm record={record} action={action} onDone={onDone} /> : null}
    </View>
  );
}
