import type { RecordEnvelope, ServiceSuggestions } from '@taxfiller/api-types';
import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { View } from 'react-native';
import { hasStatus } from '../../../api/query/apiError';
import { Text } from '../../../components/ui';
import { useCopy } from '../../../i18n/useCopy';
import { localText } from '../../../interview/logic';
import { toHref } from '../../../platform';
import { useAuth, useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import { useFlag } from '../../flags/useFlag';
import { suggestionsQuery } from '../api/serviceCatalogueQueries';
import { useFirm } from '../hooks/FirmProvider';
import { can } from '../model/more';
import { nameIn } from '../model/rows';
import { isOnDemand, ownedOf } from '../model/serviceCatalogue';
import { startWorkHref } from '../model/startWork';
import { Section } from './FileParts';
import { ChipButton } from './FirmParts';

type Suggestion = ServiceSuggestions['items'][number];

interface Step {
  key: 'proposal' | 'start' | 'add';
  href: string;
}

/** What a member may do next with a suggestion: offer it, start it, or first add the service to the firm. */
function useSteps(clientId: string): (s: Suggestion) => Step[] {
  const { me } = useFirm();
  return (s) => {
    if (ownedOf(s) !== 'live') {
      const href = `/firm/service-catalogue?service=${encodeURIComponent(s.serviceKey)}`;
      return can(me, 'firm.manage') && ownedOf(s) === 'none' ? [{ key: 'add', href }] : [];
    }
    const query = new URLSearchParams({ client: clientId, service: s.serviceKey }).toString();
    const start = startWorkHref({ client: clientId, entity: s.entityId, service: s.serviceKey });
    return [
      ...(can(me, 'proposal.write')
        ? [{ key: 'proposal' as const, href: `/firm/proposals/new?${query}` }]
        : []),
      ...(isOnDemand(s.recurrence) && can(me, 'job.write')
        ? [{ key: 'start' as const, href: start }]
        : []),
    ];
  };
}

function SuggestionRow({
  suggestion,
  entity,
  steps,
}: Readonly<{ suggestion: Suggestion; entity: string; steps: Step[] }>) {
  const copyOf = useCopy();
  const colors = useColors();
  const router = useRouter();
  const { lang } = useI18n();
  const name = localText(suggestion.name, lang);
  const owned = ownedOf(suggestion);
  const id = `${suggestion.serviceKey}-${suggestion.entityId}`;
  const often = copyOf(`firm.cat.often.${suggestion.recurrence}`);
  return (
    <View testID={`sug-${id}`} style={{ gap: space.xs }}>
      <Text variant="answer">{name}</Text>
      <Text variant="caption" color={colors.textSecondary}>
        {`${entity} · ${often}`}
      </Text>
      <Text>{copyOf('firm.sug.why', { reason: localText(suggestion.reason, lang) })}</Text>
      {owned === 'live' ? null : (
        <Text variant="caption" color={colors.textSecondary}>
          {copyOf(owned === 'retired' ? 'firm.sug.retired' : 'firm.sug.notOwned')}
        </Text>
      )}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
        {steps.map((step) => (
          <ChipButton
            key={step.key}
            testID={`sug-${step.key}-${id}`}
            label={copyOf(`firm.sug.${step.key}`)}
            accessibilityLabel={[copyOf(`firm.sug.${step.key}`), name].join(': ')}
            onPress={() => {
              router.push(toHref(step.href));
            }}
          />
        ))}
      </View>
    </View>
  );
}

/** The rows of the company chosen on the page, or all of them. */
function aboutEntity<T extends { entityId: string }>(rows: T[], entityId: string | undefined): T[] {
  return rows.filter((row) => entityId === undefined || row.entityId === entityId);
}

function Suggestions({
  clientId,
  entities,
  entityId,
}: Readonly<{ clientId: string; entities: RecordEnvelope[]; entityId: string | undefined }>) {
  const copyOf = useCopy();
  const colors = useColors();
  const { api } = useAuth();
  const stepsOf = useSteps(clientId);
  const query = useQuery(suggestionsQuery(api, clientId));
  if (query.isPending || (query.isError && hasStatus(query.error, 404, 403))) return null;
  const items = aboutEntity(query.data?.items ?? [], entityId);
  const missing = aboutEntity(query.data?.missingFacts ?? [], entityId);
  return (
    <Section
      id="client-suggestions"
      title={copyOf('firm.sug.title')}
      note={copyOf('firm.sug.note')}
      failed={query.isError}
      onRetry={() => {
        void query.refetch();
      }}
    >
      {items.length === 0 ? (
        <Text color={colors.textSecondary} testID="sug-none">
          {copyOf('firm.sug.none')}
        </Text>
      ) : null}
      <View style={{ gap: space.lg }}>
        {items.map((s) => (
          <SuggestionRow
            key={`${s.serviceKey}-${s.entityId}`}
            suggestion={s}
            entity={nameIn(entities, s.entityId)}
            steps={stepsOf(s)}
          />
        ))}
      </View>
      {missing.map((m) => (
        <Text
          key={`${m.fact}-${m.entityId}`}
          variant="caption"
          color={colors.textSecondary}
          testID={`sug-missing-${m.fact}-${m.entityId}`}
        >
          {copyOf(`firm.sug.missing.${m.fact}`, { entity: nameIn(entities, m.entityId) })}
        </Text>
      ))}
    </Section>
  );
}

/**
 * On a client's page (TX16, flag `firm.service_catalogue`): the services its data points to, each with the reason, and
 * the next step. Only shown; nothing is offered or started by itself. `entityId` narrows to the company chosen above.
 */
export function ServiceSuggestionsCard(
  props: Readonly<{
    clientId: string;
    entities: RecordEnvelope[];
    entityId: string | undefined;
  }>,
) {
  const on = useFlag('firm.service_catalogue');
  return on ? <Suggestions {...props} /> : null;
}
