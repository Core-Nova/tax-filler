import type { CatalogueService } from '@taxfiller/api-types';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, ScrollView, View } from 'react-native';
import {
  Field,
  LinkButton,
  PrimaryButton,
  SecondaryButton,
  Tap,
  Text,
} from '../../../components/ui';
import { useCopy } from '../../../i18n/useCopy';
import { localText } from '../../../interview/logic';
import { toHref } from '../../../platform';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import { useFirm } from '../hooks/FirmProvider';
import { type CatalogueFlow, useServiceCatalogue } from '../hooks/useServiceCatalogue';
import { can } from '../model/more';
import {
  FREQUENCIES,
  NO_FILTER,
  type ServiceGroup,
  addResultLines,
  ownedOf,
} from '../model/serviceCatalogue';
import { Caption, ChoiceRow, Section } from './FileParts';
import { ChipButton, FirmFrame, PartialNote } from './FirmParts';
import { ServicePreview } from './ServicePreview';

export const SERVICES_HREF = '/firm/engagements?tab=services';

/** The name with its tick box; what the firm has already is said in words instead of a box. */
function ChooseLine({
  service,
  name,
  flow,
  manage,
}: Readonly<{ service: CatalogueService; name: string; flow: CatalogueFlow; manage: boolean }>) {
  const copyOf = useCopy();
  const colors = useColors();
  const owned = ownedOf(service);
  if (owned !== 'none' || !manage) {
    return (
      <>
        <Text variant="answer">{name}</Text>
        {owned === 'none' ? null : (
          <Text
            variant="caption"
            color={owned === 'live' ? colors.brand : colors.textSecondary}
            testID={`cat-owned-${service.key}`}
          >
            {copyOf(`firm.cat.owned.${owned}`)}
          </Text>
        )}
      </>
    );
  }
  const checked = flow.chosen.has(service.key);
  return (
    <Tap
      testID={`cat-choose-${service.key}`}
      accessibilityRole="checkbox"
      accessibilityLabel={copyOf('firm.cat.choose', { name })}
      accessibilityState={{ checked, disabled: flow.adding }}
      aria-checked={checked}
      disabled={flow.adding}
      onPress={() => {
        flow.toggle(service.key);
      }}
      style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}
    >
      <Text color={colors.brand}>{checked ? '☑' : '☐'}</Text>
      <View style={{ flex: 1 }}>
        <Text variant="answer">{name}</Text>
      </View>
    </Tap>
  );
}

function ServiceRow({
  service,
  flow,
  manage,
}: Readonly<{ service: CatalogueService; flow: CatalogueFlow; manage: boolean }>) {
  const copyOf = useCopy();
  const colors = useColors();
  const { lang } = useI18n();
  const [open, setOpen] = useState(false);
  const name = localText(service.name, lang);
  const often = copyOf(`firm.cat.often.${service.recurrence}`);
  const counts = copyOf('firm.cat.counts', {
    steps: String(service.stepCount),
    documents: String(service.documentCount),
  });
  return (
    <View testID={`cat-${service.key}`} style={{ gap: space.xs }}>
      <ChooseLine service={service} name={name} flow={flow} manage={manage} />
      <Text>{localText(service.description, lang)}</Text>
      <Text variant="caption" color={colors.textSecondary}>
        {`${often} · ${counts}`}
      </Text>
      <View style={{ flexDirection: 'row' }}>
        <ChipButton
          testID={`cat-open-${service.key}`}
          label={copyOf(open ? 'firm.cat.previewClose' : 'firm.cat.preview')}
          accessibilityLabel={
            open ? copyOf('firm.cat.previewClose') : copyOf('firm.cat.previewOf', { name })
          }
          onPress={() => {
            setOpen(!open);
          }}
        />
      </View>
      {open ? <ServicePreview serviceKey={service.key} name={name} /> : null}
    </View>
  );
}

/** Search, how often and the kind of service; the counts of the kinds are the whole catalogue's. */
function Filters({ flow }: Readonly<{ flow: CatalogueFlow }>) {
  const copyOf = useCopy();
  const { lang } = useI18n();
  const { filter, setFilter } = flow;
  return (
    <View style={{ gap: space.sm }}>
      <Field
        testID="cat-search"
        label={copyOf('firm.cat.search')}
        value={filter.text}
        onChangeText={(text) => {
          setFilter({ ...filter, text });
        }}
        autoCapitalize="none"
      />
      <Caption text={copyOf('firm.cat.often')} />
      <ChoiceRow
        id="cat-often"
        choices={FREQUENCIES.map((f) => ({ value: f, label: copyOf(`firm.cat.often.${f}`) }))}
        value={filter.recurrence}
        onChange={(recurrence) => {
          setFilter({ ...filter, recurrence });
        }}
        none={copyOf('firm.cat.often.all')}
      />
      <Caption text={copyOf('firm.cat.group')} />
      <ChoiceRow
        id="cat-group"
        choices={(flow.catalogue?.groups ?? []).map((g) => ({
          value: g.key,
          label: `${localText(g.name, lang)} (${String(g.count)})`,
        }))}
        value={filter.group}
        onChange={(group) => {
          setFilter({ ...filter, group });
        }}
        none={copyOf('firm.cat.group.all')}
      />
    </View>
  );
}

/** What the last addition made, step by step, with a way to repeat the half that failed. */
function AddResult({ flow }: Readonly<{ flow: CatalogueFlow }>) {
  const copyOf = useCopy();
  const colors = useColors();
  const router = useRouter();
  if (flow.refused) {
    return (
      <Text color={colors.error} accessibilityRole="alert" testID="cat-refused">
        {copyOf(`firm.cat.${flow.refused}`)}
      </Text>
    );
  }
  if (!flow.result) return null;
  return (
    <View style={{ gap: space.xs }} accessibilityRole="alert" testID="cat-result">
      {addResultLines(flow.result).map((line) => (
        <Text key={line.key} color={line.tone === 'warn' ? colors.warning : colors.text}>
          {copyOf(line.key, line.values)}
        </Text>
      ))}
      {flow.result.templates.status === 'failed' ? (
        <SecondaryButton
          testID="cat-retry"
          label={copyOf('firm.cat.retry')}
          disabled={flow.adding}
          onPress={flow.again}
        />
      ) : null}
      <LinkButton
        align="flex-start"
        testID="cat-to-services"
        label={copyOf('firm.cat.toServices')}
        onPress={() => {
          router.push(toHref(SERVICES_HREF));
        }}
      />
    </View>
  );
}

/** The foot of the page: how many are chosen and the one primary button, always in reach. */
function AddBar({ flow, manage }: Readonly<{ flow: CatalogueFlow; manage: boolean }>) {
  const copyOf = useCopy();
  const colors = useColors();
  if (!manage) {
    return (
      <Text variant="caption" color={colors.textSecondary} testID="cat-read-only">
        {copyOf('firm.cat.readOnly')}
      </Text>
    );
  }
  const count = flow.keys.length;
  return (
    <View style={{ gap: space.sm, paddingVertical: space.sm }} testID="cat-bar">
      <AddResult flow={flow} />
      <Text variant="caption" color={colors.textSecondary} testID="cat-count">
        {count === 0
          ? copyOf('firm.cat.addNone')
          : copyOf('firm.cat.selected', { count: String(count) })}
      </Text>
      <PrimaryButton
        testID="cat-add"
        label={copyOf('firm.cat.add')}
        disabled={count === 0}
        loading={flow.adding}
        onPress={flow.add}
      />
    </View>
  );
}

function Groups({
  groups,
  flow,
  manage,
}: Readonly<{ groups: ServiceGroup[]; flow: CatalogueFlow; manage: boolean }>) {
  return (
    <>
      {groups.map((group) => (
        <Section key={group.key} id={`cat-group-${group.key}-list`} title={group.title}>
          <View style={{ gap: space.lg }}>
            {group.services.map((service) => (
              <ServiceRow key={service.key} service={service} flow={flow} manage={manage} />
            ))}
          </View>
        </Section>
      ))}
    </>
  );
}

/**
 * The ready-made services a firm may add to its catalogue (TX16, `/firm/service-catalogue`, flag
 * `firm.service_catalogue`): groups, search, how often, a preview of each, several chosen and added at once. Members
 * without `firm.manage` read only. A 404 means the flag is off for the firm.
 */
export function ServiceCatalogueScreen({ service }: Readonly<{ service?: string }>) {
  const copyOf = useCopy();
  const colors = useColors();
  const { me } = useFirm();
  const manage = can(me, 'firm.manage');
  const flow = useServiceCatalogue(service);
  if (flow.off) {
    return (
      <FirmFrame title={copyOf('firm.cat.title')}>
        <Text testID="cat-off" color={colors.textSecondary}>
          {copyOf('firm.cat.off')}
        </Text>
      </FirmFrame>
    );
  }
  return (
    <FirmFrame title={copyOf('firm.cat.title')}>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ gap: space.md, paddingBottom: space.xl }}
      >
        <Text color={colors.textSecondary}>{copyOf('firm.cat.note')}</Text>
        {flow.loading ? (
          <ActivityIndicator color={colors.brand} accessibilityLabel={copyOf('firm.loading')} />
        ) : null}
        {flow.failed ? <PartialNote name="catalogue" onRetry={flow.reload} /> : null}
        {flow.catalogue?.verify ? (
          <Text variant="caption" color={colors.warning} testID="cat-verify">
            {copyOf('firm.cat.verify')}
          </Text>
        ) : null}
        {flow.catalogue ? <Filters flow={flow} /> : null}
        {flow.catalogue && flow.groups.length === 0 ? (
          <View style={{ gap: space.sm }} testID="cat-none">
            <Text color={colors.textSecondary}>{copyOf('firm.cat.none')}</Text>
            <SecondaryButton
              testID="cat-clear"
              label={copyOf('firm.cat.clear')}
              onPress={() => {
                flow.setFilter(NO_FILTER);
              }}
            />
          </View>
        ) : null}
        <Groups groups={flow.groups} flow={flow} manage={manage} />
      </ScrollView>
      {flow.catalogue ? <AddBar flow={flow} manage={manage} /> : null}
    </FirmFrame>
  );
}
