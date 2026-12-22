import type { RecordEnvelope } from '@taxfiller/api-types';
import { useCallback, useMemo, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { Field, PrimaryButton, Text } from '../../../components/ui';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import { useCopy } from '../../../i18n/useCopy';
import { useDirectory } from '../hooks/useDirectory';
import { itemsOfLoad, useRecords } from '../hooks/useRecordCalls';
import {
  EMPTY_LEAD,
  LEAD_KINDS,
  LEAD_STAGES,
  type LeadForm,
  LOST_REASONS,
  REFERRAL_SOURCES,
  crmOff,
  inStage,
  leadBody,
  leadProblem,
  leadView,
  sortLeads,
  stageCounts,
  stepOverdue,
} from '../model/crm';
import { formatDate } from '../../../i18n/dates';
import { Caption, ChoiceRow, patchOf } from './FileParts';
import { ChipButton, FirmFrame } from './FirmParts';
import { type ListContext, RecordList, type RowInfo } from './RecordSections';

const todayIso = () => new Date().toISOString().slice(0, 10);

function StageChips({
  counts,
  stage,
  onPick,
}: {
  counts: Record<string, number>;
  stage: string;
  onPick: (stage: string) => void;
}) {
  const copyOf = useCopy();
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }} testID="lead-stages">
      <ChipButton
        testID="lead-stage-all"
        label={copyOf('firm.leads.all')}
        selected={stage === ''}
        onPress={() => onPick('')}
      />
      {LEAD_STAGES.map((s) => (
        <ChipButton
          key={s}
          testID={`lead-stage-${s}`}
          label={`${copyOf(`firm.leads.stage.${s}`)} (${counts[s] ?? 0})`}
          selected={stage === s}
          onPress={() => onPick(s)}
        />
      ))}
    </View>
  );
}

function LoseRow({ lead, ctx }: { lead: RecordEnvelope; ctx: ListContext }) {
  const copyOf = useCopy();
  const [reason, setReason] = useState('');
  const lose = lead.actions.find((a) => a.key === 'lose');
  if (!lose) return null;
  return (
    <View style={{ gap: space.xs }} testID={`lead-lose-${lead.id}`}>
      <Caption text={copyOf('firm.leads.lostPick')} />
      <ChoiceRow
        id={`lead-reason-${lead.id}`}
        choices={LOST_REASONS.map((r) => ({
          value: r,
          label: copyOf(`firm.leads.lostReason.${r}`),
        }))}
        value={reason}
        onChange={setReason}
      />
      <ChipButton
        testID={`lead-lose-go-${lead.id}`}
        label={copyOf('firm.leads.lose')}
        disabled={ctx.busy || reason === ''}
        onPress={() => void ctx.writes.move(lead, lose, { lostReason: reason })}
      />
    </View>
  );
}

/** A new lead or enquiry; also the "New client" create dialog of the palette. */
export function NewLead({
  ctx,
  people,
}: {
  ctx: ListContext;
  people: { id: string; name: string }[];
}) {
  const copyOf = useCopy();
  const [form, setForm] = useState<LeadForm>(EMPTY_LEAD);
  const [shown, setShown] = useState(false);
  const set = patchOf(setForm);
  const problem = shown ? leadProblem(form) : null;
  return (
    <View style={{ gap: space.sm }} testID="lead-form">
      <Text variant="answer" accessibilityRole="header" aria-level={3}>
        {copyOf('firm.leads.new')}
      </Text>
      <Field
        testID="lead-name"
        label={copyOf('firm.leads.name')}
        value={form.name}
        onChangeText={(name) => set({ name })}
        maxLength={120}
        {...(problem === 'name' ? { error: copyOf('firm.leads.nameMissing') } : {})}
      />
      <Caption text={copyOf('firm.leads.kind')} />
      <ChoiceRow
        id="lead-kind"
        choices={LEAD_KINDS.map((k) => ({ value: k, label: copyOf(`firm.leads.kind.${k}`) }))}
        value={form.kind}
        onChange={(kind) => set({ kind })}
      />
      <Field
        testID="lead-contact"
        label={copyOf('firm.leads.contactName')}
        value={form.contactName}
        onChangeText={(contactName) => set({ contactName })}
        maxLength={120}
      />
      <Field
        testID="lead-email"
        label={copyOf('firm.leads.email')}
        value={form.email}
        onChangeText={(email) => set({ email })}
        autoCapitalize="none"
        keyboardType="email-address"
        {...(problem === 'email' ? { error: copyOf('firm.leads.emailInvalid') } : {})}
      />
      <Caption text={copyOf('firm.referral.source')} />
      <ChoiceRow
        id="lead-referral"
        choices={REFERRAL_SOURCES.map((s) => ({
          value: s,
          label: copyOf(`firm.referral.source.${s}`),
        }))}
        value={form.referralSource}
        onChange={(referralSource) => set({ referralSource })}
        none={copyOf('firm.referral.none')}
      />
      <Caption text={copyOf('firm.leads.ownerPick')} />
      <ChoiceRow
        id="lead-owner"
        choices={people.map((p) => ({ value: p.id, label: p.name }))}
        value={form.ownerId}
        onChange={(ownerId) => set({ ownerId })}
        none={copyOf('firm.leads.noOwner')}
      />
      <Field
        testID="lead-next-on"
        label={copyOf('firm.leads.nextStepOn')}
        value={form.nextStepOn}
        onChangeText={(nextStepOn) => set({ nextStepOn })}
        autoCapitalize="none"
        {...(problem === 'date' ? { error: copyOf('firm.leads.dateInvalid') } : {})}
      />
      <Field
        testID="lead-next-text"
        label={copyOf('firm.leads.nextStepText')}
        value={form.nextStep}
        onChangeText={(nextStep) => set({ nextStep })}
        maxLength={200}
      />
      <PrimaryButton
        testID="lead-add"
        label={copyOf('firm.leads.add')}
        loading={ctx.busy}
        onPress={() => {
          setShown(true);
          if (leadProblem(form)) return;
          void ctx.writes.create(leadBody(form)).then((ok) => {
            if (ok) {
              setForm(EMPTY_LEAD);
              setShown(false);
            }
          });
        }}
      />
    </View>
  );
}

/**
 * The firm's lead pipeline (AF39, flag `firm.crm`): prospects by stage with an owner and a next step. Every move is a
 * button the server offers (so the board works with the keyboard), losing asks for a reason, winning makes the client
 * group. With the flag off the service answers 404 and the screen says so.
 */
export function LeadsScreen({ onOpenClient }: { onOpenClient: (clientId: string) => void }) {
  const copyOf = useCopy();
  const colors = useColors();
  const { lang } = useI18n();
  const directory = useDirectory();
  const [stage, setStage] = useState('');
  const probe = useRecords('leads', { limit: 100 }, 'board');
  const all = itemsOfLoad(probe.state);
  const counts = useMemo(() => stageCounts(all), [all]);
  const people = directory.people.filter((p) => !directory.inactive.has(p.id));
  const describe = useCallback(
    (lead: RecordEnvelope): RowInfo => {
      const v = leadView(lead);
      const lines = [
        lead.status.label ?? lead.status.key,
        v.ownerId ? copyOf('firm.leads.owner', { name: directory.memberName(v.ownerId) }) : '',
        v.nextStepOn
          ? copyOf('firm.leads.nextStep', {
              date: formatDate(v.nextStepOn, lang),
              text: v.nextStep,
            })
          : v.nextStep,
        v.referralSource ? copyOf(`firm.referral.source.${v.referralSource}`) : '',
        v.lostReason
          ? copyOf('firm.leads.lostBecause', {
              reason: copyOf(`firm.leads.lostReason.${v.lostReason}`),
            })
          : '',
      ];
      const overdue = stepOverdue(v, todayIso());
      return {
        title: String((lead.data as { name?: string }).name ?? lead.id.slice(0, 8)),
        lines,
        ...(overdue ? { warn: copyOf('firm.leads.overdue') } : {}),
      };
    },
    [copyOf, directory, lang],
  );
  const off = probe.state.status === 'error' && crmOff(probe.state.code);
  return (
    <FirmFrame title={copyOf('firm.leads.title')}>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ gap: space.md, paddingBottom: space.xl }}
      >
        {off ? (
          <Text color={colors.textSecondary} testID="leads-off">
            {copyOf('firm.leads.off')}
          </Text>
        ) : (
          <RecordList
            id="leads"
            title={copyOf('firm.leads.list')}
            note={copyOf('firm.leads.note')}
            type="leads"
            params={{ limit: 100 }}
            paramsKey="board"
            describe={describe}
            empty={copyOf('firm.leads.empty')}
            head={<StageChips counts={counts} stage={stage} onPick={setStage} />}
            arrange={(items) => sortLeads(inStage(items, stage))}
            rowExtra={(lead, ctx) => (
              <View style={{ gap: space.xs }}>
                <LoseRow lead={lead} ctx={ctx} />
                {leadView(lead).clientId ? (
                  <ChipButton
                    testID={`lead-open-${lead.id}`}
                    label={copyOf('firm.leads.openClient')}
                    onPress={() => onOpenClient(leadView(lead).clientId)}
                  />
                ) : null}
              </View>
            )}
            form={(ctx) => <NewLead ctx={ctx} people={people} />}
          />
        )}
      </ScrollView>
    </FirmFrame>
  );
}
