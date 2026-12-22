import type { FirmScreen } from '@taxfiller/api-types';
import { useCallback, useMemo, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { Card, PrimaryButton, Text } from '../../../components/ui';
import { useColors } from '../../../providers';
import { space } from '../../../theme/tokens';
import { useCopy } from '../../../i18n/useCopy';
import { isoDay } from '../../../i18n/dates';
import type { FirmApi } from '../api/firmApi';
import { useFirm } from '../hooks/FirmProvider';
import { useDirectory } from '../hooks/useDirectory';
import { useOnboarding } from '../hooks/useOnboarding';
import { useOpenRecord } from '../hooks/useOpenRecord';
import { itemsOfLoad, moveBody, useCalls, useRecords } from '../hooks/useRecordCalls';
import { crmOff } from '../model/crm';
import {
  type BoardFilter,
  JOINED_SECTIONS,
  type NextStep,
  type OnboardingCard,
  cardsIn,
  columnsOf,
  onboardingCards,
  stageTotals,
} from '../model/onboarding';
import { isPartial } from '../model/screens';
import { ProposalFormView } from './EngagementForms';
import { serviceChoices, writeProblem } from './EngagementsScreen';
import { CallNoticeLine } from './FileParts';
import { FirmFrame, LoadGate } from './FirmParts';
import { MeetingPanel } from './MeetingPanel';
import { BoardCard, BoardColumn, NewClientForm, StageCounters } from './OnboardingParts';

/** The form open above the board: a new client, the first meeting of a card, or its proposal. */
type Panel =
  | { kind: 'new' }
  | { kind: 'book'; card: OnboardingCard }
  | { kind: 'proposal'; card: OnboardingCard }
  | null;

/** What a next step needs: the API, the call runner, and the ways out of the board. */
interface StepDeps {
  api: FirmApi;
  run: (call: () => Promise<unknown>) => Promise<boolean>;
  openRecord: (type: string, id: string) => void;
  openClient: (clientId: string) => void;
  setPanel: (panel: Panel) => void;
}

/** Takes a card's next step through the flow that already exists for it. */
export function takeStep(card: OnboardingCard, step: NextStep, deps: StepDeps): void {
  const { lead, clientId } = card;
  if (step.kind === 'prospect') {
    void deps.run(() => deps.api.transition('leads', lead.id, lead.version, moveBody(step.action)));
  } else if (step.kind === 'book') {
    deps.setPanel({ kind: 'book', card });
  } else if (step.kind === 'startAml') {
    void deps.run(() => deps.api.create('aml-files', { clientId }));
  } else if (step.kind === 'openAml') {
    deps.openRecord('aml-files', step.id);
  } else if (step.kind === 'draftProposal') {
    deps.setPanel({ kind: 'proposal', card });
  } else if (step.kind === 'sendProposal') {
    const { proposal } = step;
    void deps.run(() => deps.api.sendProposal(proposal.id, proposal.version, {}));
  } else if (step.kind === 'openProposal') {
    deps.openRecord('proposals', step.id);
  } else {
    deps.openClient(clientId);
  }
}

/** The proposal of one card, in the proposals' own form with its client already chosen. */
function ProposalPanel({
  card,
  busy,
  onCreate,
}: Readonly<{
  card: OnboardingCard;
  busy: boolean;
  onCreate: (body: Record<string, unknown>) => Promise<boolean>;
}>) {
  const copyOf = useCopy();
  const services = useRecords('services', { limit: 100 });
  return (
    <View style={{ gap: space.sm }} testID="onb-proposal">
      <Text variant="answer" accessibilityRole="header" aria-level={2}>
        {copyOf('firm.onb.panel.proposal', { name: card.name })}
      </Text>
      <ProposalFormView
        busy={busy}
        clients={[{ value: card.clientId, label: card.name }]}
        services={serviceChoices(itemsOfLoad(services.state))}
        initialClient={card.clientId}
        onSubmit={(_, body) => onCreate(body)}
      />
    </View>
  );
}

/** The open form above the board, if any. */
function PanelView({
  panel,
  busy,
  create,
  close,
  done,
}: Readonly<{
  panel: NonNullable<Panel>;
  busy: boolean;
  create: (type: 'leads' | 'proposals', body: Record<string, unknown>) => Promise<boolean>;
  close: () => void;
  done: () => void;
}>) {
  const copyOf = useCopy();
  const { me } = useFirm();
  const directory = useDirectory();
  if (panel.kind === 'new') {
    const people = directory.people.filter((p) => !directory.inactive.has(p.id));
    return (
      <Card>
        <NewClientForm
          people={people}
          busy={busy}
          onCreate={(body) => create('leads', body)}
          onClose={close}
        />
      </Card>
    );
  }
  if (panel.kind === 'proposal') {
    return (
      <Card>
        <ProposalPanel card={panel.card} busy={busy} onCreate={(b) => create('proposals', b)} />
      </Card>
    );
  }
  return (
    <View style={{ gap: space.sm }} testID="onb-book">
      <Text variant="answer" accessibilityRole="header" aria-level={2}>
        {copyOf('firm.onb.panel.book', { name: panel.card.name })}
      </Text>
      <MeetingPanel
        panel={{ kind: 'new', day: isoDay(new Date()), clientId: panel.card.clientId }}
        directory={directory}
        mine={me.memberId}
        onDone={done}
        onClose={close}
      />
    </View>
  );
}

/** The columns with their cards, side by side; a narrow screen scrolls sideways. */
function Board({
  screen,
  filter,
  busy,
  onStep,
}: Readonly<{
  screen: FirmScreen;
  filter: BoardFilter;
  busy: boolean;
  onStep: (card: OnboardingCard, step: NextStep | 'open') => void;
}>) {
  const directory = useDirectory();
  const cards = useMemo(() => onboardingCards(screen), [screen]);
  return (
    <ScrollView horizontal contentContainerStyle={{ gap: space.md, paddingBottom: space.md }}>
      {columnsOf(filter).map((stage) => {
        const column = cardsIn(cards, stage);
        return (
          <BoardColumn key={stage} stage={stage} count={column.length}>
            {column.map((card) => (
              <BoardCard
                key={card.id}
                card={card}
                ownerName={card.ownerId ? directory.memberName(card.ownerId) : ''}
                busy={busy}
                onOpen={() => {
                  onStep(card, 'open');
                }}
                onNext={() => {
                  if (card.next) onStep(card, card.next);
                }}
              />
            ))}
          </BoardColumn>
        );
      })}
    </ScrollView>
  );
}

/**
 * The firm's onboarding board (demo "Onboarding", flag `firm.crm`): every lead from enquiry through meeting, AML checks,
 * proposal and signature to an active client. A card opens the record of its stage in the side sheet and offers the
 * next step through the existing flows; "New client" adds an enquiry. With the flag off the read is 404 and the screen
 * says so.
 */
export function OnboardingScreen({
  onOpenClient,
}: Readonly<{ onOpenClient: (clientId: string) => void }>) {
  const copyOf = useCopy();
  const colors = useColors();
  const { api } = useFirm();
  const openRecord = useOpenRecord();
  const { state, reload } = useOnboarding();
  const calls = useCalls(reload, writeProblem);
  const [filter, setFilter] = useState<BoardFilter>('open');
  const [panel, setPanel] = useState<Panel>(null);
  const totals = useMemo(
    () => stageTotals(state.status === 'ready' ? onboardingCards(state.data) : []),
    [state],
  );
  const onStep = useCallback(
    (card: OnboardingCard, step: NextStep | 'open') => {
      if (step === 'open') {
        openRecord(card.open.type, card.open.id);
        return;
      }
      takeStep(card, step, { api, run: calls.run, openRecord, openClient: onOpenClient, setPanel });
    },
    [api, calls.run, openRecord, onOpenClient],
  );
  const create = useCallback(
    async (type: 'leads' | 'proposals', body: Record<string, unknown>) => {
      const ok = await calls.run(() => api.create(type, body));
      if (ok) setPanel(null);
      return ok;
    },
    [api, calls],
  );
  const close = useCallback(() => {
    setPanel(null);
  }, []);
  const done = useCallback(() => {
    setPanel(null);
    reload();
  }, [reload]);
  const off = state.status === 'error' && crmOff(state.code);
  return (
    <FirmFrame title={copyOf('firm.onb.title')}>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ gap: space.md, paddingBottom: space.xl }}
      >
        <Text color={colors.textSecondary}>{copyOf('firm.onb.note')}</Text>
        {off ? (
          <Text color={colors.textSecondary} testID="onb-off">
            {copyOf('firm.onb.off')}
          </Text>
        ) : (
          <LoadGate load={state} onRetry={reload}>
            {(screen) => (
              <View style={{ gap: space.md }}>
                <View style={{ alignSelf: 'flex-start' }}>
                  <PrimaryButton
                    testID="onb-new"
                    label={copyOf('firm.onb.new')}
                    onPress={() => {
                      setPanel({ kind: 'new' });
                    }}
                  />
                </View>
                <StageCounters totals={totals} filter={filter} onPick={setFilter} />
                {isPartial(screen, ...JOINED_SECTIONS) ? (
                  <Text color={colors.warning} testID="onb-partial" accessibilityRole="alert">
                    {copyOf('firm.onb.partial')}
                  </Text>
                ) : null}
                <CallNoticeLine notice={calls.notice} onReload={reload} />
                {panel ? (
                  <PanelView
                    panel={panel}
                    busy={calls.busy}
                    create={create}
                    close={close}
                    done={done}
                  />
                ) : null}
                <Board screen={screen} filter={filter} busy={calls.busy} onStep={onStep} />
              </View>
            )}
          </LoadGate>
        )}
      </ScrollView>
    </FirmFrame>
  );
}
