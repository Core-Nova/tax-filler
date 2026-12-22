import type { RecordEnvelope } from '@taxfiller/api-types';
import { type ReactNode, useState } from 'react';
import { View } from 'react-native';
import { Card, Field, PrimaryButton, SecondaryButton, Text } from '../../../components/ui';
import { useColors } from '../../../providers';
import { space } from '../../../theme/tokens';
import { useCopy } from '../../../i18n/useCopy';
import { StatusChip } from '../../records/components/PanelParts';
import {
  EMPTY_LEAD,
  LEAD_KINDS,
  type LeadForm,
  REFERRAL_SOURCES,
  leadBody,
  leadProblem,
} from '../model/crm';
import {
  type BoardFilter,
  ONBOARDING_STAGES,
  type OnboardingCard,
  type OnboardingStage,
} from '../model/onboarding';
import { Caption, ChoiceRow, patchOf } from './FileParts';
import { ChipButton } from './FirmParts';

/** The width of one column of the board: four fit a desktop, a phone scrolls sideways. */
export const COLUMN_WIDTH = 264;

/** "Open" and "All", then one counter per stage that shows only that stage (demo: stage counters as filters). */
export function StageCounters({
  totals,
  filter,
  onPick,
}: Readonly<{
  totals: Record<OnboardingStage, number>;
  filter: BoardFilter;
  onPick: (filter: BoardFilter) => void;
}>) {
  const copyOf = useCopy();
  const stages: OnboardingStage[] = [...ONBOARDING_STAGES, 'lost'];
  return (
    <View
      style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}
      testID="onb-filters"
      accessibilityLabel={copyOf('firm.onb.stages')}
    >
      {(['open', 'all'] as const).map((f) => (
        <ChipButton
          key={f}
          testID={`onb-filter-${f}`}
          label={copyOf(`firm.onb.filter.${f}`)}
          selected={filter === f}
          onPress={() => {
            onPick(f);
          }}
        />
      ))}
      {stages.map((s) => (
        <ChipButton
          key={s}
          testID={`onb-filter-${s}`}
          label={copyOf('firm.onb.count', {
            stage: copyOf(`firm.onb.stage.${s}`),
            n: String(totals[s]),
          })}
          selected={filter === s}
          onPress={() => {
            onPick(s);
          }}
        />
      ))}
    </View>
  );
}

/** One status line per record the card has: "AML: Draft". */
function cardLines(card: OnboardingCard): { what: string; record: RecordEnvelope }[] {
  const lines: { what: string; record: RecordEnvelope | undefined }[] = [
    { what: 'meeting', record: card.meeting },
    { what: 'aml', record: card.aml },
    { what: 'proposal', record: card.proposal },
    { what: 'intake', record: card.intake },
  ];
  return lines.flatMap((l) => (l.record ? [{ what: l.what, record: l.record }] : []));
}

/** The record a card's chip shows: the one it opens (the lead while it is an enquiry). */
function chipRecord(card: OnboardingCard): RecordEnvelope {
  const all = [card.lead, card.meeting, card.aml, card.proposal].filter(
    (r): r is RecordEnvelope => r !== undefined,
  );
  return all.find((r) => r.id === card.open.id) ?? card.lead;
}

/** A card: name, owner, where each step stands, "Open" (the side sheet) and the next step's button. */
export function BoardCard({
  card,
  ownerName,
  busy,
  onOpen,
  onNext,
}: Readonly<{
  card: OnboardingCard;
  ownerName: string;
  busy: boolean;
  onOpen: () => void;
  onNext: () => void;
}>) {
  const copyOf = useCopy();
  const colors = useColors();
  return (
    <View testID={`onb-card-${card.id}`}>
      <Card>
        <View style={{ gap: space.xs }}>
          <Text variant="answer">{card.name}</Text>
          <StatusChip status={chipRecord(card).status} />
          {ownerName ? (
            <Text variant="caption" color={colors.textSecondary}>
              {copyOf('firm.onb.owner', { name: ownerName })}
            </Text>
          ) : null}
          {cardLines(card).map((l) => (
            <Text key={l.what} variant="caption" color={colors.textSecondary}>
              {copyOf('firm.onb.line', {
                what: copyOf(`firm.onb.what.${l.what}`),
                status: l.record.status.label ?? l.record.status.key,
              })}
            </Text>
          ))}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
            <ChipButton
              testID={`onb-open-${card.id}`}
              label={copyOf('firm.onb.open')}
              accessibilityLabel={copyOf('firm.onb.openLabel', { name: card.name })}
              onPress={onOpen}
            />
            {card.next ? (
              <ChipButton
                testID={`onb-next-${card.id}`}
                label={copyOf(`firm.onb.next.${card.next.kind}`)}
                selected
                disabled={busy}
                onPress={onNext}
              />
            ) : null}
          </View>
        </View>
      </Card>
    </View>
  );
}

/** A column of the board: its stage and count as a heading, then its cards (or "Nobody here"). */
export function BoardColumn({
  stage,
  count,
  children,
}: Readonly<{
  stage: OnboardingStage;
  count: number;
  children: ReactNode;
}>) {
  const copyOf = useCopy();
  const colors = useColors();
  return (
    <View style={{ width: COLUMN_WIDTH, gap: space.sm }} testID={`onb-col-${stage}`}>
      <Text variant="label" accessibilityRole="header" aria-level={2}>
        {copyOf('firm.onb.count', { stage: copyOf(`firm.onb.stage.${stage}`), n: String(count) })}
      </Text>
      {count === 0 ? (
        <Text variant="caption" color={colors.textSecondary}>
          {copyOf('firm.onb.empty')}
        </Text>
      ) : (
        children
      )}
    </View>
  );
}

/** "New client": the enquiry the board starts from (`POST /leads`), with the lead form's checks. */
export function NewClientForm({
  people,
  busy,
  onCreate,
  onClose,
}: Readonly<{
  people: { id: string; name: string }[];
  busy: boolean;
  onCreate: (body: Record<string, unknown>) => Promise<boolean>;
  onClose: () => void;
}>) {
  const copyOf = useCopy();
  const [form, setForm] = useState<LeadForm>(EMPTY_LEAD);
  const [shown, setShown] = useState(false);
  const set = patchOf(setForm);
  const problem = shown ? leadProblem(form) : null;
  return (
    <View style={{ gap: space.sm }} testID="onb-new-form">
      <Text variant="answer" accessibilityRole="header" aria-level={2}>
        {copyOf('firm.onb.new')}
      </Text>
      <Caption text={copyOf('firm.onb.newNote')} />
      <Field
        testID="onb-name"
        label={copyOf('firm.leads.name')}
        value={form.name}
        onChangeText={(name) => {
          set({ name });
        }}
        maxLength={120}
        {...(problem === 'name' ? { error: copyOf('firm.leads.nameMissing') } : {})}
      />
      <Caption text={copyOf('firm.leads.kind')} />
      <ChoiceRow
        id="onb-kind"
        choices={LEAD_KINDS.map((k) => ({ value: k, label: copyOf(`firm.leads.kind.${k}`) }))}
        value={form.kind}
        onChange={(kind) => {
          set({ kind });
        }}
      />
      <Field
        testID="onb-contact"
        label={copyOf('firm.leads.contactName')}
        value={form.contactName}
        onChangeText={(contactName) => {
          set({ contactName });
        }}
        maxLength={120}
      />
      <Field
        testID="onb-email"
        label={copyOf('firm.leads.email')}
        value={form.email}
        onChangeText={(email) => {
          set({ email });
        }}
        autoCapitalize="none"
        keyboardType="email-address"
        {...(problem === 'email' ? { error: copyOf('firm.leads.emailInvalid') } : {})}
      />
      <Caption text={copyOf('firm.referral.source')} />
      <ChoiceRow
        id="onb-referral"
        choices={REFERRAL_SOURCES.filter((s) => s !== 'self_signup').map((s) => ({
          value: s,
          label: copyOf(`firm.referral.source.${s}`),
        }))}
        value={form.referralSource}
        onChange={(referralSource) => {
          set({ referralSource });
        }}
        none={copyOf('firm.referral.none')}
      />
      <Caption text={copyOf('firm.leads.ownerPick')} />
      <ChoiceRow
        id="onb-owner"
        choices={people.map((p) => ({ value: p.id, label: p.name }))}
        value={form.ownerId}
        onChange={(ownerId) => {
          set({ ownerId });
        }}
        none={copyOf('firm.leads.noOwner')}
      />
      <PrimaryButton
        testID="onb-create"
        label={copyOf('firm.onb.create')}
        loading={busy}
        onPress={() => {
          setShown(true);
          if (leadProblem(form)) return;
          void onCreate(leadBody(form));
        }}
      />
      <SecondaryButton testID="onb-close" label={copyOf('firm.onb.close')} onPress={onClose} />
    </View>
  );
}
