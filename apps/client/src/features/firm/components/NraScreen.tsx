import { useCallback, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { Field, PrimaryButton } from '../../../components/ui';
import { useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import { useCopy } from '../../../i18n/useCopy';
import { useDirectory } from '../hooks/useDirectory';
import { itemsOfLoad, useRecords } from '../hooks/useRecordCalls';
import { formatDate, sofiaDay } from '../../../i18n/dates';
import { type LetterForm, byUrgency, letterBody, letterProblem, letterRow } from '../model/letters';
import { nameIn, titleOf } from '../model/rows';
import { Caption, ChoiceRow, patchOf } from './FileParts';
import { FirmFrame } from './FirmParts';
import { type ListContext, RecordList, type RowInfo } from './RecordSections';

const VIA = ['email', 'post', 'portal'] as const;

function LetterFormView({ ctx }: { ctx: ListContext }) {
  const copyOf = useCopy();
  const directory = useDirectory();
  const [clientId, setClientId] = useState('');
  const entities = useRecords(
    'entities',
    { limit: 100, ...(clientId ? { client: clientId } : {}) },
    clientId,
  );
  const start: LetterForm = { entityId: '', title: '', due: '', via: 'email', reference: '' };
  const [form, setForm] = useState<LetterForm>(start);
  const [shown, setShown] = useState(false);
  const problem = shown ? letterProblem(form) : null;
  const set = patchOf(setForm);
  return (
    <View style={{ gap: space.sm }} testID="letter-form">
      <Caption text={copyOf('firm.nra.new')} />
      <ChoiceRow
        id="letter-client"
        choices={directory.clients.map((c) => ({ value: c.id, label: c.name }))}
        value={clientId}
        onChange={(v) => {
          setClientId(v);
          set({ entityId: '' });
        }}
      />
      <ChoiceRow
        id="letter-entity"
        choices={itemsOfLoad(entities.state)
          .filter(() => clientId !== '')
          .map((e) => ({ value: e.id, label: titleOf(e) }))}
        value={form.entityId}
        onChange={(entityId) => set({ entityId })}
      />
      {problem === 'entity' ? <Caption text={copyOf('firm.nra.entityMissing')} /> : null}
      <Field
        testID="letter-title"
        label={copyOf('firm.nra.letterTitle')}
        value={form.title}
        onChangeText={(title) => set({ title })}
        {...(problem === 'title' ? { error: copyOf('firm.nra.titleMissing') } : {})}
      />
      <Field
        testID="letter-due"
        label={copyOf('firm.nra.dueLabel')}
        hint={copyOf('firm.nra.dueHint')}
        value={form.due}
        onChangeText={(due) => set({ due })}
        {...(problem === 'due' ? { error: copyOf('firm.nra.dueInvalid') } : {})}
      />
      <ChoiceRow
        id="letter-via"
        choices={VIA.map((v) => ({ value: v, label: copyOf(`firm.nra.via.${v}`) }))}
        value={form.via}
        onChange={(via) => set({ via: via as LetterForm['via'] })}
      />
      <Field
        testID="letter-ref"
        label={copyOf('firm.nra.reference')}
        value={form.reference}
        onChangeText={(reference) => set({ reference })}
      />
      <PrimaryButton
        testID="letter-save"
        label={copyOf('firm.nra.add')}
        loading={ctx.busy}
        onPress={() => {
          setShown(true);
          if (letterProblem(form)) return;
          void ctx.writes.create(letterBody(form, clientId)).then((ok) => {
            if (ok) {
              setForm(start);
              setShown(false);
            }
          });
        }}
      />
    </View>
  );
}

/** The register of letters from the NRA: due dates, owner, partner approval of the reply and the reply itself (AF25). */
export function NraScreen({ onOpen }: { onOpen: (type: string, id: string) => void }) {
  const copyOf = useCopy();
  const { lang } = useI18n();
  const directory = useDirectory();
  const entities = useRecords('entities', { limit: 100 });
  const today = sofiaDay(new Date());
  const describe = useCallback(
    (record: Parameters<typeof letterRow>[0]): RowInfo => {
      const r = letterRow(record, today);
      return {
        title: r.title,
        lines: [
          [
            r.entityId ? nameIn(itemsOfLoad(entities.state), r.entityId) : '',
            r.reference,
            r.via ? copyOf(`firm.nra.via.${r.via}`) : '',
            r.statusLabel,
          ]
            .filter(Boolean)
            .join(' · '),
          r.due
            ? copyOf('firm.nra.due', { date: formatDate(r.due, lang) })
            : copyOf('firm.nra.noDue'),
          r.ownerId ? copyOf('firm.nra.owner', { name: directory.memberName(r.ownerId) }) : '',
          r.approvedBy
            ? copyOf('firm.nra.approvedBy', { name: directory.memberName(r.approvedBy) })
            : '',
        ],
        warn:
          r.state === 'overdue'
            ? copyOf('firm.nra.overdue', { days: String(Math.abs(r.days ?? 0)) })
            : r.state === 'soon'
              ? copyOf('firm.nra.soon', { days: String(r.days ?? 0) })
              : undefined,
        severe: r.state === 'overdue',
      };
    },
    [copyOf, directory, entities.state, lang, today],
  );
  return (
    <FirmFrame title={copyOf('firm.nra.title')}>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ gap: space.md, paddingBottom: space.xl }}
      >
        <RecordList
          id="nra"
          title={copyOf('firm.nra.letters')}
          note={copyOf('firm.nra.note')}
          type="nra-letters"
          describe={describe}
          onOpen={onOpen}
          empty={copyOf('firm.nra.empty')}
          arrange={(items) =>
            byUrgency(items.map((r) => letterRow(r, today))).map((row) => row.record)
          }
          form={(ctx) => <LetterFormView ctx={ctx} />}
        />
      </ScrollView>
    </FirmFrame>
  );
}
