import type { RecordEnvelope } from '@taxfiller/api-types';
import { View } from 'react-native';
import { useCopy } from '../../../i18n/useCopy';
import { useLoad } from '../../../api/query/useLoad';
import { space } from '../../../theme/tokens';
import { useFirm } from '../hooks/FirmProvider';
import { useOpenRecord } from '../hooks/useOpenRecord';
import { moneyText } from '../model/billing';
import { dataOf } from '../model/invoiceDocs';
import { noteIds } from '../model/invoiceFacts';
import { CreditBox } from './CreditBox';
import { DebitBox } from './DebitBox';
import { ChipButton } from './FirmParts';
import { IssueBox } from './IssueBox';

/** The credit and debit notes of an invoice, each a way to open it. */
function NoteLinks({ record }: Readonly<{ record: RecordEnvelope }>) {
  const copyOf = useCopy();
  const { api } = useFirm();
  const open = useOpenRecord();
  const ids = noteIds(record);
  const notes = useLoad(() => Promise.all(ids.map((id) => api.get('invoices', id))), ids.join(','));
  if (ids.length === 0 || notes.state.status !== 'ready') return null;
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
      {notes.state.data.map((note) => {
        const { kind, number, total } = dataOf(note);
        const label = copyOf(
          kind === 'debit_note' ? 'firm.bill.debitNote' : 'firm.bill.creditNote',
          { number: number ?? '' },
        );
        return (
          <ChipButton
            key={note.id}
            testID={`note-${record.id}-${note.id}`}
            label={`${label} · ${moneyText(total)}`}
            onPress={() => {
              open('invoices', note.id);
            }}
          />
        );
      })}
    </View>
  );
}

/** What can be done with a firm's document beyond payments: issue it, credit it, add to it, and see its notes. */
export function InvoiceActions({
  record,
  onDone,
}: Readonly<{ record: RecordEnvelope; onDone: () => void }>) {
  return (
    <View style={{ gap: space.sm }}>
      <NoteLinks record={record} />
      <IssueBox record={record} onDone={onDone} />
      <CreditBox record={record} onDone={onDone} />
      <DebitBox record={record} onDone={onDone} />
    </View>
  );
}
