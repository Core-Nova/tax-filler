import { useRouter } from 'expo-router';
import { useCallback, type ReactNode } from 'react';
import { ScrollView, View } from 'react-native';
import { Card, LinkButton, PrimaryButton, Text } from '../../../components/ui';
import { useLoad } from '../../../api/query/useLoad';
import { useCopy } from '../../../i18n/useCopy';
import { toHref } from '../../../platform';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import { useFlag } from '../../flags/useFlag';
import { PartialNote } from '../../firm/components/FirmParts';
import { isPrivatePerson, usePortal } from '../../portal';
import type { PortalJourney } from '../api/journeyApi';
import { useJourneyApi } from '../api/journeyApi';
import { hasSteps, stepPath, stepStateKey, stepTitleKey } from '../model/journey';

type Todo = NonNullable<PortalJourney['first']>;

/** Where the action of a to-do leads; `approve` has no page of its own and is answered by the old home's route. */
function todoPath(todo: Todo): string {
  const paths: Record<string, string> = {
    pay: `/portal/invoices/${todo.id}`,
    request_item: '/portal/documents',
    document_later: '/portal/documents',
    questionnaire: '/portal/return/questionnaire',
    poa: `/portal/poas/${todo.id}`,
    sign: `/portal/proposals/${todo.id}`,
    approve: '/portal/return',
  };
  return paths[todo.kind] ?? '/portal';
}

/** The five steps in order, as a list a screen reader counts; the state is words, not colour alone. */
function Stepper({ journey }: Readonly<{ journey: PortalJourney }>) {
  const colors = useColors();
  const copyOf = useCopy();
  const router = useRouter();
  return (
    <View
      testID="journey-steps"
      accessibilityRole="list"
      accessibilityLabel={copyOf('portal.journey.steps')}
      style={{ gap: space.sm }}
    >
      {journey.steps.map((step, i) => {
        const path = stepPath(step);
        const title = `${String(i + 1)}. ${copyOf(stepTitleKey(step.key))}`;
        return (
          <View
            key={step.key}
            testID={`journey-step-${step.key}`}
            accessibilityRole="listitem"
            style={{
              flexDirection: 'row',
              flexWrap: 'wrap',
              gap: space.sm,
              alignItems: 'baseline',
            }}
          >
            <Text
              variant="label"
              color={step.state === 'unavailable' ? colors.textSecondary : colors.text}
            >
              {title}
            </Text>
            <Text
              variant="caption"
              testID={`journey-state-${step.key}`}
              color={step.state === 'current' ? colors.brand : colors.textSecondary}
            >
              {copyOf(stepStateKey(step.state))}
            </Text>
            {path && step.state !== 'done' ? (
              <LinkButton
                testID={`journey-open-${step.key}`}
                label={copyOf('portal.journey.open')}
                accessibilityLabel={`${copyOf('portal.journey.open')}: ${copyOf(stepTitleKey(step.key))}`}
                onPress={() => {
                  router.push(toHref(path));
                }}
              />
            ) : null}
          </View>
        );
      })}
    </View>
  );
}

/** The one thing to do first, with its own button. */
function FirstTask({ todo }: Readonly<{ todo: Todo }>) {
  const colors = useColors();
  const copyOf = useCopy();
  const router = useRouter();
  return (
    <Card>
      <View style={{ gap: space.xs }} testID="journey-first">
        <Text variant="caption" color={colors.textSecondary}>
          {copyOf(`portal.todo.kind.${todo.kind}`)}
        </Text>
        <Text variant="answer">{todo.title}</Text>
        <PrimaryButton
          testID="journey-first-action"
          label={copyOf(`portal.journey.action.${todo.kind}`)}
          onPress={() => {
            router.push(toHref(todoPath(todo)));
          }}
        />
      </View>
    </Card>
  );
}

/** The sections of the page: the title is an h2 under the frame's h1. */
function Part({
  id,
  title,
  children,
}: Readonly<{ id: string; title: string; children: ReactNode }>) {
  return (
    <View style={{ gap: space.sm }} testID={id}>
      <Text variant="answer" accessibilityRole="header" aria-level={2}>
        {title}
      </Text>
      {children}
    </View>
  );
}

/** The journey of a private person: the stepper, the first task, what waits, and what the firm is doing now. */
export function JourneyView({
  journey,
  onRetry,
}: Readonly<{ journey: PortalJourney; onRetry: () => void }>) {
  const copyOf = useCopy();
  const colors = useColors();
  return (
    <ScrollView
      testID="journey-home"
      style={{ flex: 1 }}
      contentContainerStyle={{ gap: space.md, paddingBottom: space.xl }}
    >
      {(journey.partial ?? []).map((name) => (
        <PartialNote key={name} name={name} onRetry={onRetry} />
      ))}
      <Part id="journey-stepper" title={copyOf('portal.journey.title')}>
        <Stepper journey={journey} />
      </Part>
      {journey.first ? (
        <Part id="journey-first-part" title={copyOf('portal.journey.first')}>
          <FirstTask todo={journey.first} />
        </Part>
      ) : (
        <Text testID="journey-nothing">{copyOf('portal.journey.nothing')}</Text>
      )}
      {journey.waiting.length > 0 ? (
        <Part id="journey-waiting" title={copyOf('portal.journey.waiting')}>
          {journey.waiting.map((todo) => (
            <Text key={`${todo.kind}-${todo.id}`} color={colors.textSecondary}>
              {[copyOf(`portal.todo.kind.${todo.kind}`), todo.title].join(': ')}
            </Text>
          ))}
        </Part>
      ) : null}
      {journey.firmDoing ? (
        <Part id="journey-firm" title={copyOf('portal.journey.firmDoing')}>
          <Text testID="journey-firm-doing">{journey.firmDoing.text}</Text>
        </Part>
      ) : null}
    </ScrollView>
  );
}

function JourneyLoaded({ fallback }: Readonly<{ fallback: ReactNode }>) {
  const api = useJourneyApi();
  const { client } = usePortal();
  const { lang } = useI18n();
  const { state, reload } = useLoad(() => api.journey(client), `${lang}|${client ?? ''}`);
  const retry = useCallback(() => {
    reload();
  }, [reload]);
  if (state.status === 'loading') return null;
  if (state.status === 'error' || !hasSteps(state.data)) return <>{fallback}</>;
  return <JourneyView journey={state.data} onRetry={retry} />;
}

/**
 * The Home of a private person (AF59, flag `portal.journey`): the journey from the BFF; off, for a company client, or
 * when the journey cannot be read, the old to-do list (`fallback`) shows as before.
 */
export function JourneyOrHome({ fallback }: Readonly<{ fallback: ReactNode }>) {
  const on = useFlag('portal.journey');
  const { entities, client } = usePortal();
  return on && isPrivatePerson(entities, client) ? (
    <JourneyLoaded fallback={fallback} />
  ) : (
    <>{fallback}</>
  );
}
