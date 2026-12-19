import type { RecordEnvelope } from '@taxfiller/api-types';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { Text } from '../../../components/ui';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import { lockText } from '../../records';
import { useFirm } from '../hooks/FirmProvider';
import { useCopy } from '../../../i18n/useCopy';
import { useDirectory } from '../hooks/useDirectory';
import {
  type CallNotice,
  itemsOfLoad,
  useCalls,
  useRecordWrites,
  useRecords,
} from '../hooks/useRecordCalls';
import { formatDate } from '../../../i18n/dates';
import { moneyLine, proposalSummary } from '../model/engagements';
import { nameIn, titleOf } from '../model/rows';
import { EngagementFormView, ProposalFormView, ServiceFormView } from './EngagementForms';
import { FeeLetterSection } from './FeeLetterSection';
import { CallNoticeLine, Caption, ChoiceRow, MoveButtons, Section } from './FileParts';
import { ChipButton, FirmFrame } from './FirmParts';

const TABS = ['services', 'engagements', 'proposals'] as const;
type Tab = (typeof TABS)[number];

/** The line of a refused write: conflict (reload), forbidden, invalid or generic. */
export function writeProblem(problem: { status: number }): CallNotice {
  const { status } = problem;
  if (status === 409 || status === 428) return { key: 'firm.eng.conflict', reload: true };
  if (status === 403) return { key: 'firm.guard.forbidden', reload: false };
  const invalid = status === 400 || status === 422;
  return { key: invalid ? 'firm.eng.invalid' : 'firm.guard.failed', reload: false };
}

const moveLabel =
  (copyOf: ReturnType<typeof useCopy>) => (a: { key: string; label?: string | undefined }) =>
    a.label ?? copyOf(`firm.eng.move.${a.key}`);

function ServicesTab({ manage }: { manage: boolean }) {
  const copyOf = useCopy();
  const colors = useColors();
  const list = useRecords('services', { limit: 100 });
  const calls = useCalls(list.reload, writeProblem);
  const writes = useRecordWrites('services', calls);
  return (
    <Section
      id="services"
      title={copyOf('firm.eng.services')}
      note={copyOf('firm.eng.servicesNote')}
      failed={list.state.status === 'error'}
      onRetry={list.reload}
    >
      {itemsOfLoad(list.state).map((service) => {
        const d = service.data as {
          name?: string;
          key?: string;
          recurrence?: string;
          defaultFee?: { amount?: string; currency?: string };
        };
        const parts = [
          d.key,
          d.recurrence ? copyOf(`firm.eng.recurrence.${d.recurrence}`) : '',
          moneyLine(d.defaultFee),
          service.status.label ?? service.status.key,
        ];
        return (
          <View key={service.id} testID={`service-${service.id}`} style={{ gap: space.xs }}>
            <Text variant="answer">{d.name ?? d.key}</Text>
            <Text variant="caption" color={colors.textSecondary}>
              {parts.filter(Boolean).join(' · ')}
            </Text>
            {manage ? (
              <MoveButtons
                record={service}
                busy={calls.busy}
                label={moveLabel(copyOf)}
                onMove={(r, a, input) => void writes.move(r, a, input)}
              />
            ) : null}
          </View>
        );
      })}
      {manage ? (
        <ServiceFormView busy={calls.busy} onSubmit={writes.create} />
      ) : (
        <Text variant="caption" color={colors.textSecondary}>
          {copyOf('firm.eng.servicesReadOnly')}
        </Text>
      )}
      <CallNoticeLine notice={calls.notice} onReload={list.reload} />
    </Section>
  );
}

function serviceChoices(items: ReturnType<typeof itemsOfLoad>) {
  return items.map((s) => ({
    value: String((s.data as { key?: string }).key ?? ''),
    label: titleOf(s),
  }));
}

function EngagementsTab() {
  const copyOf = useCopy();
  const colors = useColors();
  const { lang } = useI18n();
  const [entity, setEntity] = useState('');
  const entities = itemsOfLoad(useRecords('entities', { limit: 100 }).state);
  const services = useRecords('services', { limit: 100 });
  const list = useRecords('engagements', { limit: 100, ...(entity ? { entity } : {}) }, entity);
  const calls = useCalls(list.reload, writeProblem);
  const writes = useRecordWrites('engagements', calls);
  const entityChoices = entities.map((e) => ({ value: e.id, label: titleOf(e) }));
  const items = itemsOfLoad(list.state);
  return (
    <Section
      id="engagements"
      title={copyOf('firm.eng.engagements')}
      failed={list.state.status === 'error'}
      onRetry={list.reload}
    >
      <Caption text={copyOf('firm.eng.entityFilter')} />
      <ChoiceRow
        id="eng-filter"
        choices={entityChoices}
        value={entity}
        onChange={setEntity}
        none={copyOf('firm.pipeline.filter.all')}
      />
      {items.length === 0 ? (
        <Text color={colors.textSecondary}>{copyOf('firm.eng.engagementsEmpty')}</Text>
      ) : null}
      {items.map((eng) => {
        const d = eng.data as {
          entityId?: string;
          serviceKey?: string;
          from?: string;
          to?: string;
          fee?: { amount?: string; currency?: string };
        };
        const period = `${formatDate(d.from ?? '', lang)}${d.to ? ` – ${formatDate(d.to, lang)}` : ''}`;
        return (
          <View key={eng.id} testID={`engagement-${eng.id}`} style={{ gap: space.xs }}>
            <Text variant="answer">{`${nameIn(entities, d.entityId ?? '')} · ${d.serviceKey ?? ''}`}</Text>
            <Text variant="caption" color={colors.textSecondary}>
              {`${period} · ${moneyLine(d.fee)} · ${eng.status.label ?? eng.status.key}`}
            </Text>
          </View>
        );
      })}
      <EngagementFormView
        busy={calls.busy}
        entities={entityChoices}
        services={serviceChoices(itemsOfLoad(services.state))}
        onSubmit={writes.create}
      />
      <CallNoticeLine notice={calls.notice} onReload={list.reload} />
    </Section>
  );
}

/** The name of a catalogue service by its key; the key itself when the firm has no such service. */
function serviceNameOf(services: RecordEnvelope[], key: string): string {
  const match = services.find((s) => (s.data as { key?: string }).key === key);
  return match ? titleOf(match) : key;
}

function ProposalsTab() {
  const copyOf = useCopy();
  const colors = useColors();
  const { api } = useFirm();
  const directory = useDirectory();
  const services = useRecords('services', { limit: 100 });
  const list = useRecords('proposals', { limit: 100 });
  const calls = useCalls(list.reload, writeProblem);
  const writes = useRecordWrites('proposals', calls);
  return (
    <Section
      id="proposals"
      title={copyOf('firm.eng.proposals')}
      failed={list.state.status === 'error'}
      onRetry={list.reload}
    >
      {itemsOfLoad(list.state).map((p) => {
        const s = proposalSummary(p);
        const total = s.total ? ` · ${copyOf('firm.eng.total', { total: s.total })}` : '';
        return (
          <View key={p.id} testID={`proposal-${p.id}`} style={{ gap: space.xs }}>
            <Text variant="answer">{s.title}</Text>
            <Text variant="caption" color={colors.textSecondary}>
              {`${p.status.label ?? p.status.key} · ${copyOf('firm.eng.lines', { n: String(s.lines) })}${total}`}
            </Text>
            {s.lock ? (
              <Text testID={`proposal-lock-${p.id}`} color={colors.warning}>
                {copyOf(lockText(s.lock))}
              </Text>
            ) : null}
            {s.canSend ? (
              <ChipButton
                testID={`proposal-send-${p.id}`}
                label={copyOf('firm.eng.send')}
                disabled={calls.busy}
                onPress={() => void calls.run(() => api.sendProposal(p.id, p.version, {}))}
              />
            ) : null}
            <MoveButtons
              record={p}
              busy={calls.busy}
              label={moveLabel(copyOf)}
              onMove={(r, a, input) => void writes.move(r, a, input)}
            />
            <FeeLetterSection
              proposal={p}
              serviceName={(key) => serviceNameOf(itemsOfLoad(services.state), key)}
              onChanged={list.reload}
            />
          </View>
        );
      })}
      <ProposalFormView
        busy={calls.busy}
        clients={directory.clients.map((c) => ({ value: c.id, label: c.name }))}
        services={serviceChoices(itemsOfLoad(services.state))}
        onSubmit={(_, body) => writes.create(body)}
      />
      <Text variant="caption" color={colors.textSecondary}>
        {copyOf('firm.eng.signedNote')}
      </Text>
      <CallNoticeLine notice={calls.notice} onReload={list.reload} />
    </Section>
  );
}

/** Services catalogue, engagements per company x service x period, and proposals (AF07, AF32). */
export function EngagementsScreen() {
  const copyOf = useCopy();
  const { me } = useFirm();
  const [tab, setTab] = useState<Tab>('engagements');
  const manage = me.permissions?.includes('firm.manage') ?? false;
  return (
    <FirmFrame title={copyOf('firm.eng.title')}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
        {TABS.map((t) => (
          <ChipButton
            key={t}
            testID={`eng-tab-${t}`}
            label={copyOf(`firm.eng.tab.${t}`)}
            selected={tab === t}
            onPress={() => setTab(t)}
          />
        ))}
      </View>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ gap: space.md, paddingBottom: space.xl }}
      >
        {tab === 'services' ? <ServicesTab manage={manage} /> : null}
        {tab === 'engagements' ? <EngagementsTab /> : null}
        {tab === 'proposals' ? <ProposalsTab /> : null}
      </ScrollView>
    </FirmFrame>
  );
}
