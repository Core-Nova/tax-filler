import type { RecordEnvelope, RegistrationType } from '@taxfiller/api-types';
import { useState } from 'react';
import { View } from 'react-native';
import { SecondaryButton, Text } from '../../../components/ui';
import { formatDate, sofiaDay } from '../../../i18n/dates';
import { useCopy } from '../../../i18n/useCopy';
import { localText } from '../../../interview/logic';
import { useAuth, useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import { outcomeOf } from '../api/firmApi';
import { makeFollowUps } from '../api/registrationQueries';
import { useFirm } from '../hooks/FirmProvider';
import { useOpenRecord } from '../hooks/useOpenRecord';
import { useOutcomeCalls } from '../hooks/useOutcomeCalls';
import { itemsOfLoad, useRecords } from '../hooks/useRecordCalls';
import { toggledId } from '../model/clientFile';
import { can } from '../model/more';
import {
  type FollowUpRow,
  type RegistrationDocument,
  documentCount,
  followUpRows,
  mayEdit,
  nextDate,
  registrationOf,
  toggledDocument,
} from '../model/registrations';
import type { SheetData } from '../model/sheetData';
import { titleOf } from '../model/rows';
import { CallNoticeLine, Caption, ChoiceRow, MultiChoiceRow, Section } from './FileParts';
import { ChipButton } from './FirmParts';
import { RegistrationMoves } from './RegistrationMoves';
import { KindFacts, TermText, VerifyMark, useRegistrationTypes } from './RegistrationParts';

type Calls = ReturnType<typeof useOutcomeCalls>;

interface PartProps {
  data: SheetData;
  calls: Calls;
}

/** The day that matters now; a late one says so in words. */
function NextDate({ record }: Readonly<{ record: RecordEnvelope }>) {
  const copyOf = useCopy();
  const colors = useColors();
  const { lang } = useI18n();
  const next = nextDate(record, sofiaDay(new Date()));
  if (!next) return null;
  const line = copyOf(next.key, { date: formatDate(next.date, lang) });
  return (
    // a11y-ok: the words "the date has passed" carry the meaning, colour is extra
    <Text testID="regs-next" color={next.late ? colors.error : colors.text}>
      {next.late ? `${line} · ${copyOf('firm.regs.late')}` : line}
    </Text>
  );
}

function About({
  record,
  type,
}: Readonly<{ record: RecordEnvelope; type: RegistrationType | undefined }>) {
  const copyOf = useCopy();
  const { lang } = useI18n();
  const data = registrationOf(record);
  const event = type ? localText(type.event, lang) : '';
  return (
    <Section id="regs-about" title={type ? localText(type.name, lang) : copyOf('firm.regs.about')}>
      <NextDate record={record} />
      {event && !data.eventDate && type?.term ? (
        <Text testID="regs-no-event">{copyOf('firm.regs.noEvent', { event })}</Text>
      ) : null}
      {data.feeVerify && !type ? (
        <VerifyMark text={copyOf('firm.regs.fee.verify')} testID="regs-fee-verify" />
      ) : null}
      {type ? <KindFacts type={type} channel={data.channel ?? 'electronic'} /> : null}
    </Section>
  );
}

function DocumentRow({
  document,
  index,
  onToggle,
  busy,
}: Readonly<{
  document: RegistrationDocument;
  index: number;
  onToggle: (() => void) | null;
  busy: boolean;
}>) {
  const copyOf = useCopy();
  const colors = useColors();
  const { lang } = useI18n();
  const { title, receivedOn } = document;
  const facts = [
    document.notarised ? copyOf('firm.regs.doc.notarised') : '',
    document.optional ? copyOf('firm.regs.doc.optional') : '',
    receivedOn
      ? copyOf('firm.regs.doc.received', { date: formatDate(receivedOn, lang) })
      : copyOf('firm.regs.doc.missing'),
  ];
  const label = copyOf(receivedOn ? 'firm.regs.doc.undo' : 'firm.regs.doc.mark');
  return (
    <View
      accessibilityRole="listitem"
      style={{ gap: space.xs, alignItems: 'flex-start' }}
      testID={`regs-doc-${String(index)}`}
    >
      <Text>{title}</Text>
      <Text variant="caption" color={colors.textSecondary}>
        {facts.filter(Boolean).join(' · ')}
      </Text>
      {onToggle ? (
        <ChipButton
          testID={`regs-doc-toggle-${String(index)}`}
          label={label}
          accessibilityLabel={`${label}: ${title}`}
          disabled={busy}
          onPress={onToggle}
        />
      ) : null}
    </View>
  );
}

/** The documents of this case; one that came in is marked with the day. */
function Documents({ data, calls }: Readonly<PartProps>) {
  const copyOf = useCopy();
  const { record, onSave } = data;
  const documents = registrationOf(record).documents ?? [];
  const { got, all } = documentCount(documents);
  const writable = mayEdit(record);
  if (documents.length === 0) return null;
  return (
    <Section
      id="regs-documents"
      title={copyOf('firm.regs.documents')}
      note={copyOf('firm.regs.documents.count', { got: String(got), all: String(all) })}
    >
      <View accessibilityRole="list" style={{ gap: space.md }}>
        {documents.map((document, index) => (
          <DocumentRow
            key={`${document.title}-${String(index)}`}
            document={document}
            index={index}
            busy={calls.busy}
            onToggle={
              writable
                ? () => {
                    const next = toggledDocument(documents, index, sofiaDay(new Date()));
                    calls.run(() => onSave({ documents: next }, record.version));
                  }
                : null
            }
          />
        ))}
      </View>
    </Section>
  );
}

/** A founded company has no entity until somebody says which one it is; the work after the entry needs it. */
function WhichCompany({ data, calls }: Readonly<PartProps>) {
  const copyOf = useCopy();
  const { record, onSave } = data;
  const client = registrationOf(record).clientId ?? '';
  const list = useRecords('entities', { client, limit: 100 }, client);
  const choices = itemsOfLoad(list.state).map((e) => ({ value: e.id, label: titleOf(e) }));
  return (
    <View style={{ gap: space.sm }} testID="regs-which-company">
      <Text>{copyOf(choices.length > 0 ? 'firm.regs.company' : 'firm.regs.company.none')}</Text>
      <ChoiceRow
        id="regs-company"
        choices={choices}
        value=""
        onChange={(entityId) => {
          calls.run(() => onSave({ entityId }, record.version));
        }}
      />
    </View>
  );
}

function FollowUpLine({ row }: Readonly<{ row: FollowUpRow }>) {
  const copyOf = useCopy();
  const { lang } = useI18n();
  const openRecord = useOpenRecord();
  const name = localText(row.name, lang);
  const { jobId } = row;
  return (
    <View accessibilityRole="listitem" style={{ gap: space.xs }} testID={`regs-follow-${row.key}`}>
      <Text>{name}</Text>
      {row.term ? <TermText term={row.term} /> : null}
      {jobId ? (
        <ChipButton
          testID={`regs-follow-open-${row.key}`}
          label={copyOf('firm.regs.follow.open')}
          accessibilityLabel={`${copyOf('firm.regs.follow.open')}: ${name}`}
          onPress={() => {
            openRecord('jobs', jobId);
          }}
        />
      ) : null}
    </View>
  );
}

/** The work after the entry: shown from the start, made as jobs once it is entered. */
function FollowUps({ data, calls, type }: Readonly<PartProps & { type: RegistrationType }>) {
  const copyOf = useCopy();
  const { lang } = useI18n();
  const { api } = useAuth();
  const { me } = useFirm();
  const { record, onReload } = data;
  const [chosen, setChosen] = useState<string[]>([]);
  const rows = followUpRows(record, type);
  const missing = rows.filter((r) => r.jobId === null);
  if (rows.length === 0) return null;
  const entered = record.status.key === 'entered';
  const hasEntity = registrationOf(record).entityId !== undefined;
  const make = entered && missing.length > 0 && can(me, 'job.write');
  return (
    <Section
      id="regs-follow-ups"
      title={copyOf('firm.regs.follow')}
      note={copyOf(entered ? 'firm.regs.follow.note' : 'firm.regs.follow.later')}
    >
      <View accessibilityRole="list" style={{ gap: space.md }}>
        {rows.map((row) => (
          <FollowUpLine key={row.key} row={row} />
        ))}
      </View>
      {make && !hasEntity ? <WhichCompany data={data} calls={calls} /> : null}
      {make && hasEntity ? (
        <>
          <Caption text={copyOf('firm.regs.follow.pick')} />
          <MultiChoiceRow
            id="regs-follow-pick"
            choices={missing.map((r) => ({ value: r.key, label: localText(r.name, lang) }))}
            values={chosen}
            onToggle={(key) => {
              setChosen((current) => toggledId(current, key));
            }}
          />
          <SecondaryButton
            testID="regs-follow-make"
            label={copyOf('firm.regs.follow.make', { count: String(chosen.length) })}
            disabled={calls.busy || chosen.length === 0}
            onPress={() => {
              calls.run(async () => {
                const outcome = await outcomeOf(() => makeFollowUps(api, record.id, chosen, lang));
                if (outcome.ok) onReload();
                return outcome;
              });
            }}
          />
        </>
      ) : null}
    </Section>
  );
}

/**
 * Under a registration in its record sheet (TX14, TX19): what the kind means, the day that matters now, the next steps
 * with what each asks for, the documents and the work after the entry. The history has its own tab.
 */
export function RegistrationSection({ data }: Readonly<{ data: SheetData }>) {
  const copyOf = useCopy();
  const colors = useColors();
  const calls = useOutcomeCalls();
  const { record, onAction, onReload } = data;
  const { typeOf, failed } = useRegistrationTypes();
  const type = typeOf(registrationOf(record).kind);
  return (
    <View style={{ gap: space.lg }} testID="registration">
      <CallNoticeLine notice={calls.notice} onReload={onReload} testID="regs-notice" />
      <RegistrationMoves record={record} onAction={onAction} calls={calls} />
      <About record={record} type={type} />
      {failed ? (
        <Text color={colors.textSecondary} testID="regs-types-failed">
          {copyOf('firm.regs.types.failed')}
        </Text>
      ) : null}
      <Documents data={data} calls={calls} />
      {type ? <FollowUps data={data} calls={calls} type={type} /> : null}
    </View>
  );
}
