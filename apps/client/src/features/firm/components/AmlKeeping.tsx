import type { RecordEnvelope } from '@taxfiller/api-types';
import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { useLoad } from '../../../api/query/useLoad';
import { DangerAction } from '../../../components/ConfirmDialog';
import { Field, PrimaryButton, Text } from '../../../components/ui';
import { formatDate } from '../../../i18n/dates';
import type { Language } from '../../../i18n/messages';
import { useCopy } from '../../../i18n/useCopy';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import { useFirm } from '../hooks/FirmProvider';
import {
  type AmlRetentionBody,
  type AmlRound,
  HOLD_REASONS,
  keepingOf,
  longerBody,
  yearBody,
} from '../model/amlKeeping';
import { can } from '../model/more';
import { Caption } from './FileParts';
import { ChipButton } from './FirmParts';
import type { ListContext } from './RecordSections';

type PartProps = Readonly<{ record: RecordEnvelope; ctx: ListContext }>;
type Checked = { body: AmlRetentionBody } | { error: string };

function LongerForm({ record, ctx }: PartProps) {
  const copyOf = useCopy();
  const { api } = useFirm();
  const { keepUntil } = keepingOf(record);
  const [day, setDay] = useState('');
  const [year, setYear] = useState('');
  const [error, setError] = useState<{ field: 'day' | 'year'; key: string } | null>(null);
  const save = useCallback(
    (field: 'day' | 'year', checked: Checked) => {
      if ('error' in checked) {
        setError({ field, key: checked.error });
        return;
      }
      setError(null);
      void ctx.calls.run(() => api.lengthenAmlRetention(record.id, record.version, checked.body));
    },
    [api, ctx, record],
  );
  const dayError = error?.field === 'day' ? { error: copyOf(error.key) } : {};
  const yearError = error?.field === 'year' ? { error: copyOf(error.key) } : {};
  return (
    <View style={{ gap: space.sm }}>
      {keepUntil ? (
        <>
          <Field
            testID={`keep-day-${record.id}`}
            label={copyOf('firm.aml.keep.day')}
            hint={copyOf('firm.aml.keep.dayHint')}
            value={day}
            onChangeText={setDay}
            {...dayError}
          />
          <PrimaryButton
            testID={`keep-day-save-${record.id}`}
            label={copyOf('firm.aml.keep.daySave')}
            loading={ctx.busy}
            onPress={() => {
              save('day', longerBody(day, keepUntil));
            }}
          />
        </>
      ) : null}
      <Field
        testID={`keep-year-${record.id}`}
        label={copyOf('firm.aml.keep.year')}
        hint={copyOf('firm.aml.keep.yearHint')}
        value={year}
        onChangeText={setYear}
        keyboardType="number-pad"
        {...yearError}
      />
      <PrimaryButton
        testID={`keep-year-save-${record.id}`}
        label={copyOf('firm.aml.keep.yearSave')}
        loading={ctx.busy}
        onPress={() => {
          save('year', yearBody(year));
        }}
      />
    </View>
  );
}

function HoldControl({ record, ctx }: PartProps) {
  const copyOf = useCopy();
  const { api } = useFirm();
  const { hold } = keepingOf(record);
  if (hold) {
    return (
      <DangerAction
        compact
        testID={`hold-lift-${record.id}`}
        label={copyOf('firm.aml.hold.lift')}
        title={copyOf('firm.aml.hold.liftTitle')}
        message={copyOf('firm.aml.hold.liftMessage')}
        confirmLabel={copyOf('firm.aml.hold.lift')}
        disabled={ctx.busy}
        onConfirm={() => {
          void ctx.calls.run(() => api.liftAmlHold(record.id, record.version));
        }}
      />
    );
  }
  return (
    <View style={{ gap: space.sm }}>
      <Text variant="caption">{copyOf('firm.aml.hold.why')}</Text>
      {HOLD_REASONS.map((reason) => (
        <ChipButton
          key={reason}
          testID={`hold-${reason}-${record.id}`}
          label={copyOf(`firm.aml.hold.${reason}`)}
          disabled={ctx.busy}
          onPress={() => {
            void ctx.calls.run(() => api.holdAmlFile(record.id, record.version, reason));
          }}
        />
      ))}
    </View>
  );
}

/** A partner's controls: keep the file longer, hold it or lift the hold. Others see the dates on the row only. */
export function KeepingPart({ record, ctx }: PartProps) {
  const copyOf = useCopy();
  const { me } = useFirm();
  if (!can(me, 'aml.approve')) return null;
  return (
    <View style={{ gap: space.sm }} testID={`keeping-${record.id}`}>
      <Caption text={copyOf('firm.aml.keep.title')} />
      <Text variant="caption">{copyOf('firm.aml.keep.note')}</Text>
      <LongerForm record={record} ctx={ctx} />
      <HoldControl record={record} ctx={ctx} />
    </View>
  );
}

/** A date or a time as a day in [lang]; empty when there is none. */
function dayText(value: string | undefined, lang: Language): string {
  return value ? formatDate(value, lang) : '';
}

function RoundView({
  round,
  fileId,
  memberName,
}: Readonly<{ round: AmlRound; fileId: string; memberName: (id: string) => string }>) {
  const copyOf = useCopy();
  const { lang } = useI18n();
  const { data } = round;
  const approved = data.approvedAt ?? data.lastReview;
  const lines = [
    copyOf(`firm.aml.rating.${data.rating ?? 'none'}`),
    approved && data.approvedBy
      ? copyOf('firm.aml.rounds.approved', {
          date: dayText(approved, lang),
          who: memberName(data.approvedBy),
        })
      : '',
    // a round was submitted, so every check in it was done
    ...(data.checks ?? [])
      .filter((c) => c.done)
      .map((c) =>
        copyOf('firm.aml.rounds.check', {
          check: copyOf(`firm.aml.check.${c.key}`),
          date: dayText(c.doneAt, lang),
          who: c.doneBy ? memberName(c.doneBy) : '',
        }),
      ),
    data.answers
      ? copyOf('firm.aml.rounds.answers', {
          country: data.answers.country,
          cash: copyOf(`firm.aml.${data.answers.cash}`),
          pep: copyOf(`firm.aml.${data.answers.pep}`),
          owners: copyOf(`firm.aml.structure.${data.answers.owners}`),
        })
      : '',
    ...(data.owners ?? []).map((o) => `${o.name} · ${o.sharePercent}%`),
    copyOf('firm.aml.rounds.documents', { n: String((data.documents ?? []).length) }),
  ];
  return (
    <View style={{ gap: space.xs }} testID={`round-${fileId}-${String(round.round)}`}>
      <Caption text={copyOf('firm.aml.rounds.one', { n: String(round.round) })} />
      {lines
        .filter((line) => line !== '')
        .map((line, i) => (
          <Text key={`${String(i)}:${line}`} variant="caption">
            {line}
          </Text>
        ))}
    </View>
  );
}

function RoundList({
  fileId,
  memberName,
}: Readonly<{ fileId: string; memberName: (id: string) => string }>) {
  const copyOf = useCopy();
  const colors = useColors();
  const { api } = useFirm();
  const { state } = useLoad(() => api.amlRounds(fileId), `aml-rounds:${fileId}`);
  if (state.status === 'error') {
    return <Text color={colors.warning}>{copyOf('firm.partial')}</Text>;
  }
  if (state.status !== 'ready') return null;
  if (state.data.items.length === 0) {
    return (
      <Text variant="caption" color={colors.textSecondary} testID={`rounds-empty-${fileId}`}>
        {copyOf('firm.aml.rounds.empty')}
      </Text>
    );
  }
  return (
    <>
      {state.data.items.map((r) => (
        <RoundView key={r.round} round={r} fileId={fileId} memberName={memberName} />
      ))}
    </>
  );
}

/** The earlier review rounds of a file, read when the member opens them. */
export function RoundsPart({
  record,
  memberName,
}: Readonly<{ record: RecordEnvelope; memberName: (id: string) => string }>) {
  const copyOf = useCopy();
  const [open, setOpen] = useState(false);
  return (
    <View style={{ gap: space.sm }}>
      <ChipButton
        testID={`rounds-open-${record.id}`}
        label={copyOf('firm.aml.rounds.title')}
        selected={open}
        onPress={() => {
          setOpen((o) => !o);
        }}
      />
      {open ? <RoundList fileId={record.id} memberName={memberName} /> : null}
    </View>
  );
}
