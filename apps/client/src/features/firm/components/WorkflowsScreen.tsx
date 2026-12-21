import type { RecordType, WorkflowsView } from '@taxfiller/api-types';
import { useRouter } from 'expo-router';
import { toHref } from '../../../platform';
import { useCallback } from 'react';
import { ScrollView, View } from 'react-native';
import { Text } from '../../../components/ui';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import { useFirm } from '../hooks/FirmProvider';
import { useCopy } from '../../../i18n/useCopy';
import { useLoad } from '../../../api/query/useLoad';
import { useNarrow } from '../hooks/useNarrow';
import { WORKFLOW_TABS, type WorkflowTab, kindOf, parseWorkflowTab } from '../model/workflows';
import { FirmFrame, LoadGate } from './FirmParts';
import { SheetTabBar } from './SideSheet';
import { ButtonsTab, DecisionsTab, JourneysTab, LifecyclesTab } from './WorkflowGuideTabs';
import { AutomationsTab, MapTab } from './WorkflowParts';
import { WorkflowsPhoneList } from './WorkflowsPhoneList';

/** Where the page is: the tab and, on Lifecycles, the chosen workflow (both in the address). */
export interface WorkflowsPlace {
  tab?: string | undefined;
  kind?: string | undefined;
}

function TabBody({
  view,
  place,
  onPlace,
}: {
  view: WorkflowsView;
  place: WorkflowsPlace;
  onPlace: (place: WorkflowsPlace) => void;
}) {
  const router = useRouter();
  const tab = parseWorkflowTab(place.tab);
  const onGo = useCallback((href: string) => router.push(toHref(href)), [router]);
  const onKind = useCallback(
    (type: RecordType | undefined) => onPlace({ tab: 'lifecycles', kind: type }),
    [onPlace],
  );
  if (tab === 'journeys') return <JourneysTab onGo={onGo} />;
  if (tab === 'lifecycles')
    return (
      <LifecyclesTab view={view} kind={kindOf(view, place.kind)} onKind={onKind} onGo={onGo} />
    );
  if (tab === 'automations') return <AutomationsTab view={view} />;
  if (tab === 'buttons') return <ButtonsTab onGo={onGo} />;
  if (tab === 'decisions') return <DecisionsTab onGo={onGo} />;
  return <MapTab view={view} onKind={onKind} />;
}

/**
 * Firm → Workflows (AF52), for every member: how the firm runs, from the record kinds and rules the server serves and
 * the guide's text. Six tabs on a tablet or computer; on a phone one read-only list.
 */
export function WorkflowsScreen({
  place,
  onPlace,
}: {
  place: WorkflowsPlace;
  onPlace: (place: WorkflowsPlace) => void;
}) {
  const copyOf = useCopy();
  const colors = useColors();
  const { lang } = useI18n();
  const { api } = useFirm();
  const narrow = useNarrow();
  const view = useLoad(() => api.workflows(), lang);
  const tab = parseWorkflowTab(place.tab);
  return (
    <FirmFrame title={copyOf('firm.wf.title')}>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ gap: space.md, paddingBottom: space.xl }}
      >
        <Text color={colors.textSecondary}>{copyOf('firm.wf.intro')}</Text>
        {narrow ? null : (
          <SheetTabBar
            tabs={WORKFLOW_TABS.map((key) => ({ key, label: copyOf(`firm.wf.tab.${key}`) }))}
            selected={tab}
            label={copyOf('firm.wf.tabs')}
            onSelect={(key) => onPlace({ tab: key as WorkflowTab })}
          />
        )}
        <LoadGate load={view.state} onRetry={view.reload}>
          {(data) => (
            <View style={{ gap: space.md }}>
              {narrow ? (
                <WorkflowsPhoneList view={data} />
              ) : (
                <TabBody view={data} place={place} onPlace={onPlace} />
              )}
            </View>
          )}
        </LoadGate>
      </ScrollView>
    </FirmFrame>
  );
}
