import { useRouter } from 'expo-router';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { SecondaryButton, Text } from '../../../components/ui';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import { toHref } from '../../../platform';
import { useFlag } from '../../flags/useFlag';
import { useFirm } from '../hooks/FirmProvider';
import { useCopy } from '../../../i18n/useCopy';
import {
  type CallNotice,
  itemsOfLoad,
  useCalls,
  useRecordWrites,
  useRecords,
} from '../hooks/useRecordCalls';
import { formatDate } from '../../../i18n/dates';
import { moneyLine } from '../model/engagements';
import { PROPOSALS_HREF } from '../model/proposals';
import { nameIn, titleOf } from '../model/rows';
import { EngagementFormView, ServiceFormView } from './EngagementForms';
import { CallNoticeLine, Caption, ChoiceRow, MoveButtons, Section } from './FileParts';
import { ChipButton, FirmFrame } from './FirmParts';

const TABS = ['services', 'engagements', 'proposals'] as const;
type Tab = (typeof TABS)[number];

/** The line of a refused write: conflict (reload), forbidden, invalid or generic. */
export function writeProblem(problem: { status: number; code?: string }): CallNotice {
  const { status, code } = problem;
  if (code === 'clearance_required') return { key: 'firm.clearance.required', reload: false };
  if (code === 'firm_details_incomplete') return { key: 'firm.legal.incomplete', reload: false };
  if (status === 409 || status === 428) return { key: 'firm.eng.conflict', reload: true };
  if (status === 403) return { key: 'firm.guard.forbidden', reload: false };
  const invalid = status === 400 || status === 422;
  return { key: invalid ? 'firm.eng.invalid' : 'firm.guard.failed', reload: false };
}

const moveLabel =
  (copyOf: ReturnType<typeof useCopy>) => (a: { key: string; label?: string | undefined }) =>
    a.label ?? copyOf(`firm.eng.move.${a.key}`);

/** The way to the ready-made services (TX16, flag `firm.service_catalogue`), with a sentence while the list is empty. */
function ReadyMadeServices({ empty, manage }: Readonly<{ empty: boolean; manage: boolean }>) {
  const copyOf = useCopy();
  const colors = useColors();
  const router = useRouter();
  const on = useFlag('firm.service_catalogue');
  if (!on) return null;
  return (
    <View style={{ gap: space.sm }}>
      {empty ? (
        <Text color={colors.textSecondary} testID="services-empty">
          {copyOf('firm.cat.empty')}
        </Text>
      ) : null}
      <SecondaryButton
        testID="services-ready-made"
        label={copyOf(manage ? 'firm.cat.open' : 'firm.cat.title')}
        onPress={() => {
          router.push(toHref('/firm/service-catalogue'));
        }}
      />
    </View>
  );
}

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
      <ReadyMadeServices
        empty={list.state.status === 'ready' && list.state.data.items.length === 0}
        manage={manage}
      />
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

/** The services of the catalogue as choices of a proposal line (key and name). */
export function serviceChoices(items: ReturnType<typeof itemsOfLoad>) {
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

/** Proposals have their own page under Money; the tab keeps a way there so nothing is lost. */
function ProposalsTab() {
  const copyOf = useCopy();
  const colors = useColors();
  const router = useRouter();
  return (
    <Section id="proposals" title={copyOf('firm.eng.proposals')}>
      <Text color={colors.textSecondary}>{copyOf('firm.prop.moved')}</Text>
      <View style={{ alignSelf: 'flex-start' }}>
        <ChipButton
          testID="eng-open-proposals"
          label={copyOf('firm.prop.open')}
          onPress={() => {
            router.push(toHref(PROPOSALS_HREF));
          }}
        />
      </View>
    </Section>
  );
}

/** Services catalogue and engagements per company x service x period (AF07); proposals moved to their own page (AF32). */
export function EngagementsScreen({ tab: first }: Readonly<{ tab?: string }> = {}) {
  const copyOf = useCopy();
  const { me } = useFirm();
  const [tab, setTab] = useState<Tab>(() => TABS.find((t) => t === first) ?? 'engagements');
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
