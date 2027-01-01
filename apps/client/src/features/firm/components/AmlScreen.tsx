import { useCallback, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { Field, PrimaryButton, Text } from '../../../components/ui';
import { useColors } from '../../../providers';
import { space } from '../../../theme/tokens';
import { useFirm } from '../hooks/FirmProvider';
import { useCopy } from '../../../i18n/useCopy';
import { useDirectory } from '../hooks/useDirectory';
import { sofiaDay } from '../../../i18n/dates';
import {
  ANSWERS_START,
  type AmlRow,
  type AnswersForm,
  type OwnerForm,
  amlProblemKey,
  amlRow,
  answersBody,
  answersProblem,
  extractTooOld,
  ownerBody,
  ownerProblem,
} from '../model/aml';
import { keepingOf } from '../model/amlKeeping';
import { KeepingPart, RoundsPart } from './AmlKeeping';
import { Caption, ChoiceRow, patchOf } from './FileParts';
import { ChipButton, FirmFrame } from './FirmParts';
import { type ListContext, RecordList, type RowInfo } from './RecordSections';

function YesNo({
  id,
  value,
  onChange,
}: {
  id: string;
  value: 'yes' | 'no';
  onChange: (value: 'yes' | 'no') => void;
}) {
  const copyOf = useCopy();
  return (
    <ChoiceRow
      id={id}
      choices={['yes', 'no'].map((v) => ({ value: v, label: copyOf(`firm.aml.${v}`) }))}
      value={value}
      onChange={(v) => onChange(v as 'yes' | 'no')}
    />
  );
}

function AnswersForm({ row, ctx }: { row: AmlRow; ctx: ListContext }) {
  const copyOf = useCopy();
  const { api } = useFirm();
  const [form, setForm] = useState<AnswersForm>(ANSWERS_START);
  const [shown, setShown] = useState(false);
  const set = patchOf(setForm);
  return (
    <View style={{ gap: space.sm }} testID={`answers-${row.id}`}>
      <Caption text={copyOf('firm.aml.answers')} />
      <Field
        testID={`ans-country-${row.id}`}
        label={copyOf('firm.aml.country')}
        value={form.country}
        onChangeText={(country) => set({ country })}
        autoCapitalize="characters"
        {...(shown && answersProblem(form) ? { error: copyOf('firm.aml.countryInvalid') } : {})}
      />
      <Caption text={copyOf('firm.aml.cash')} />
      <YesNo id={`ans-cash-${row.id}`} value={form.cash} onChange={(v) => set({ cash: v })} />
      <Caption text={copyOf('firm.aml.pep')} />
      <YesNo id={`ans-pep-${row.id}`} value={form.pep} onChange={(v) => set({ pep: v })} />
      <Text variant="caption">{copyOf('firm.aml.pepHint')}</Text>
      <Caption text={copyOf('firm.aml.structure')} />
      <ChoiceRow
        id={`ans-owners-${row.id}`}
        choices={['simple', 'complex'].map((v) => ({
          value: v,
          label: copyOf(`firm.aml.structure.${v}`),
        }))}
        value={form.owners}
        onChange={(v) => set({ owners: v as 'simple' | 'complex' })}
      />
      <PrimaryButton
        testID={`ans-save-${row.id}`}
        label={copyOf('firm.aml.answersSave')}
        loading={ctx.busy}
        onPress={() => {
          setShown(true);
          if (answersProblem(form)) return;
          void ctx.calls.run(() => api.setAmlAnswers(row.id, row.version, answersBody(form)));
        }}
      />
    </View>
  );
}

function Checks({ row, ctx }: { row: AmlRow; ctx: ListContext }) {
  const copyOf = useCopy();
  const colors = useColors();
  const { api } = useFirm();
  const today = sofiaDay(new Date());
  const [evidence, setEvidence] = useState(today);
  const [old, setOld] = useState(false);
  const toggle = useCallback(
    (key: string, done: boolean) => {
      if (key === 'reg' && done && extractTooOld(evidence, today)) {
        setOld(true);
        return;
      }
      setOld(false);
      void ctx.calls.run(() =>
        api.setAmlCheck(row.id, key, row.version, {
          done,
          ...(key === 'reg' && done ? { evidenceDate: evidence } : {}),
        }),
      );
    },
    [api, ctx, evidence, row, today],
  );
  return (
    <View style={{ gap: space.sm }} testID={`checks-${row.id}`}>
      <Caption text={copyOf('firm.aml.checks')} />
      <Field
        testID={`evidence-${row.id}`}
        label={copyOf('firm.aml.evidence')}
        hint={copyOf('firm.aml.evidenceHint')}
        value={evidence}
        onChangeText={setEvidence}
      />
      {old ? (
        <Text testID={`evidence-old-${row.id}`} color={colors.error} accessibilityRole="alert">
          {copyOf('firm.aml.extractOld')}
        </Text>
      ) : null}
      {row.checks.map((c) =>
        c.key === 'partner' ? (
          <Text
            key={c.key}
            variant="caption"
            color={colors.textSecondary}
            testID={`check-partner-${row.id}`}
          >
            {copyOf(c.done ? 'firm.aml.partnerDone' : 'firm.aml.partnerPending')}
          </Text>
        ) : (
          <ChipButton
            key={c.key}
            testID={`check-${c.key}-${row.id}`}
            label={`${copyOf(`firm.aml.check.${c.key}`)}: ${copyOf(c.done ? 'firm.aml.done' : 'firm.aml.notDone')}`}
            selected={c.done}
            disabled={ctx.busy}
            onPress={() => toggle(c.key, !c.done)}
          />
        ),
      )}
    </View>
  );
}

function OwnerFormView({ row, ctx }: { row: AmlRow; ctx: ListContext }) {
  const copyOf = useCopy();
  const { api } = useFirm();
  const [form, setForm] = useState<OwnerForm>({ name: '', share: '', country: '' });
  const [shown, setShown] = useState(false);
  const problem = shown ? ownerProblem(form) : null;
  const set = patchOf(setForm);
  return (
    <View style={{ gap: space.sm }} testID={`owner-form-${row.id}`}>
      <Caption
        text={copyOf('firm.aml.owners', { n: String(row.owners.length), total: row.shareTotal })}
      />
      {row.owners.map((o) => (
        <Text key={o.id} variant="caption" testID={`owner-${o.id}`}>
          {`${o.name} · ${o.share}%`}
        </Text>
      ))}
      <Field
        testID={`owner-name-${row.id}`}
        label={copyOf('firm.aml.ownerName')}
        value={form.name}
        onChangeText={(name) => set({ name })}
        {...(problem === 'name' ? { error: copyOf('firm.aml.ownerNameMissing') } : {})}
      />
      <Field
        testID={`owner-share-${row.id}`}
        label={copyOf('firm.aml.ownerShare')}
        value={form.share}
        onChangeText={(share) => set({ share })}
        keyboardType="decimal-pad"
        {...(problem === 'share' ? { error: copyOf('firm.aml.ownerShareInvalid') } : {})}
      />
      <PrimaryButton
        testID={`owner-add-${row.id}`}
        label={copyOf('firm.aml.ownerAdd')}
        loading={ctx.busy}
        onPress={() => {
          setShown(true);
          if (ownerProblem(form)) return;
          void ctx.calls
            .run(() => api.addAmlOwner(row.id, row.version, ownerBody(form)))
            .then((ok) => ok && setForm({ name: '', share: '', country: '' }));
        }}
      />
    </View>
  );
}

function Parts({
  record,
  ctx,
  memberName,
}: {
  record: Parameters<typeof amlRow>[0];
  ctx: ListContext;
  memberName: (id: string) => string;
}) {
  const copyOf = useCopy();
  const colors = useColors();
  const [open, setOpen] = useState(false);
  const row = amlRow(record);
  return (
    <View style={{ gap: space.sm }}>
      <ChipButton
        testID={`aml-parts-${row.id}`}
        label={open ? copyOf('firm.aml.partsHide') : copyOf('firm.aml.partsShow')}
        selected={open}
        onPress={() => setOpen((o) => !o)}
      />
      {open && row.locked ? (
        <Text testID={`aml-locked-${row.id}`} color={colors.warning}>
          {copyOf('firm.aml.locked')}
        </Text>
      ) : null}
      {open && !row.locked ? (
        <>
          <AnswersForm row={row} ctx={ctx} />
          <Checks row={row} ctx={ctx} />
          <OwnerFormView row={row} ctx={ctx} />
        </>
      ) : null}
      {open ? (
        <>
          <RoundsPart record={record} memberName={memberName} />
          <KeepingPart record={record} ctx={ctx} />
        </>
      ) : null}
    </View>
  );
}

/** AML files per client with checks, rating, beneficial owners and the partner's approval (AF31, ЗМИП). */
export function AmlScreen({ onOpen }: { onOpen: (type: string, id: string) => void }) {
  const copyOf = useCopy();
  const colors = useColors();
  const directory = useDirectory();
  const [clientId, setClientId] = useState('');
  const describe = useCallback(
    (record: Parameters<typeof amlRow>[0]): RowInfo => {
      const r = amlRow(record);
      const checks = r.checks
        .map((c) => `${copyOf(`firm.aml.check.${c.key}`)} ${c.done ? '✓' : '·'}`)
        .join('  ');
      const keeping = keepingOf(record);
      const needsPartner = r.rating === 'high' && r.statusKey !== 'approved';
      return {
        title: r.clientId ? directory.clientName(r.clientId) : record.id.slice(0, 8),
        lines: [
          [
            r.rating ? copyOf(`firm.aml.rating.${r.rating}`) : copyOf('firm.aml.rating.none'),
            r.statusLabel,
          ].join(' · '),
          checks,
          r.nextReview ? copyOf('firm.aml.nextReview', { date: r.nextReview }) : '',
          keeping.keepUntil ? copyOf('firm.aml.keep.until', { date: keeping.keepUntil }) : '',
          keeping.hold ? copyOf('firm.aml.hold.held') : '',
        ],
        warn: needsPartner
          ? copyOf('firm.aml.needsPartner')
          : r.missing.length > 0 && !r.locked
            ? copyOf('firm.aml.missing', {
                checks: r.missing.map((k) => copyOf(`firm.aml.check.${k}`)).join(', '),
              })
            : undefined,
      };
    },
    [copyOf, directory],
  );
  return (
    <FirmFrame title={copyOf('firm.aml.title')}>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ gap: space.md, paddingBottom: space.xl }}
      >
        <RecordList
          id="aml"
          title={copyOf('firm.aml.files')}
          note={copyOf('firm.aml.note')}
          type="aml-files"
          describe={describe}
          onOpen={onOpen}
          keyOf={(p) => ({ key: amlProblemKey(p), reload: p.status === 409 || p.status === 428 })}
          empty={copyOf('firm.aml.empty')}
          rowExtra={(record, ctx) => (
            <Parts record={record} ctx={ctx} memberName={directory.memberName} />
          )}
          form={(ctx) => (
            <View style={{ gap: space.sm }} testID="aml-new">
              <Caption text={copyOf('firm.aml.new')} />
              <ChoiceRow
                id="aml-client"
                choices={directory.clients.map((c) => ({ value: c.id, label: c.name }))}
                value={clientId}
                onChange={setClientId}
              />
              <PrimaryButton
                testID="aml-create"
                label={copyOf('firm.aml.create')}
                loading={ctx.busy}
                onPress={() => {
                  if (clientId) void ctx.writes.create({ clientId });
                }}
              />
              <Text variant="caption" color={colors.textSecondary}>
                {copyOf('firm.aml.screeningNote')}
              </Text>
            </View>
          )}
        />
      </ScrollView>
    </FirmFrame>
  );
}
