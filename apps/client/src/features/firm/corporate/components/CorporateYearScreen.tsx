import { type ReactNode, useRef } from 'react';
import { ScrollView, View } from 'react-native';
import { useLoad } from '../../../../api/query/useLoad';
import { Text } from '../../../../components/ui';
import { useCopy } from '../../../../i18n/useCopy';
import { space } from '../../../../theme/tokens';
import { printHide } from '../../../../web/print';
import { MonthHead } from '../../accounting/components/MonthHead';
import { FirmFrame, LoadGate } from '../../components/FirmParts';
import { SheetTabBar } from '../../components/SideSheet';
import { useFirm } from '../../hooks/FirmProvider';
import { titleOf } from '../../model/rows';
import { type YearData, useYear } from '../hooks/useYear';
import { type CorporateSection, SECTIONS, parseSection } from '../model/year';
import { AdvancesPanel, DividendsPanel, SizePanel } from './CheckPanels';
import { CorporateGate } from './CorporateGate';
import type { DraftMemory } from './DraftForm';
import {
  AdjustmentsPanel,
  AssetsPanel,
  ExpensesPanel,
  FiguresPanel,
  LossesPanel,
} from './InputPanels';
import { OverviewPanel } from './OverviewPanel';
import { WorkingPaper } from './PaperPanel';
import { YearHistory } from './YearHistory';
import type { YearWork } from './YearForm';

interface WorkspaceProps {
  data: YearData;
  company: string;
  section: CorporateSection;
  onSection: (section: CorporateSection) => void;
  reload: () => void;
  stamp: number;
}

/** A year without rules has no forms to show: only where it stands and what happened to it. */
const WITHOUT_RULES: readonly CorporateSection[] = ['overview', 'history'];

const PANELS: Partial<
  Record<CorporateSection, (props: Readonly<{ work: YearWork }>) => ReactNode>
> = {
  figures: FiguresPanel,
  adjustments: AdjustmentsPanel,
  assets: AssetsPanel,
  losses: LossesPanel,
  expenses: ExpensesPanel,
  advances: AdvancesPanel,
  dividends: DividendsPanel,
  size: SizePanel,
};

function SectionBody({
  data,
  company,
  section,
  onSection,
  reload,
  stamp,
}: Readonly<WorkspaceProps>) {
  const copyOf = useCopy();
  const memory: DraftMemory = useRef({});
  const { view, layout } = data;
  const heading = [company, copyOf('firm.corp.year', { year: String(view.year.data.taxYear) })]
    .filter(Boolean)
    .join(', ');
  if (section === 'history') {
    return <YearHistory yearId={view.year.id} stamp={stamp} heading={heading} />;
  }
  const Panel = PANELS[section];
  if (layout && Panel) {
    return <Panel work={{ ...data, layout, reload, stamp, onGo: onSection, memory }} />;
  }
  if (layout && section === 'paper') {
    return view.result ? (
      <WorkingPaper result={view.result} heading={heading} onGo={onSection} />
    ) : (
      <Text testID="corp-paper-none">{copyOf('firm.corp.notComputed')}</Text>
    );
  }
  return (
    <OverviewPanel view={view} hasRules={layout !== null} onGo={onSection} onReload={reload} />
  );
}

function YearWorkspace(props: Readonly<Omit<WorkspaceProps, 'company'>>) {
  const { data, onSection } = props;
  const { api } = useFirm();
  const copyOf = useCopy();
  const { entityId } = data.view.year.data;
  const entity = useLoad(() => api.get('entities', entityId), entityId);
  const company = entity.state.status === 'ready' ? titleOf(entity.state.data) : '';
  const offered = data.layout ? SECTIONS : WITHOUT_RULES;
  const section = offered.includes(props.section) ? props.section : 'overview';
  return (
    <View style={{ flex: 1, gap: space.md }}>
      <View {...printHide}>
        <MonthHead scope="corp" month={data.view.year}>
          {null}
        </MonthHead>
      </View>
      <SheetTabBar
        label={copyOf('firm.corp.sections')}
        selected={section}
        onSelect={(key) => {
          onSection(parseSection(key));
        }}
        tabs={offered.map((key) => ({ key, label: copyOf(`firm.corp.section.${key}`) }))}
      />
      <ScrollView
        // a section with text only still has to scroll with the keyboard (WCAG 2.1.1)
        tabIndex={0}
        contentContainerStyle={{ gap: space.md, paddingBottom: space.xl }}
      >
        <SectionBody {...props} section={section} company={company} />
      </ScrollView>
    </View>
  );
}

function YearBody({
  id,
  section,
  onSection,
}: Readonly<{
  id: string;
  section: CorporateSection;
  onSection: (section: CorporateSection) => void;
}>) {
  const copyOf = useCopy();
  const { state, reload, stamp } = useYear(id);
  const title =
    state.status === 'ready'
      ? copyOf('firm.corp.year', { year: String(state.data.view.year.data.taxYear) })
      : copyOf('firm.corp.title');
  return (
    <FirmFrame title={title}>
      <LoadGate load={state} onRetry={reload}>
        {(data) => (
          <YearWorkspace
            data={data}
            section={section}
            onSection={onSection}
            reload={reload}
            stamp={stamp}
          />
        )}
      </LoadGate>
    </FirmFrame>
  );
}

/** One tax year of a company (`/firm/corporate/<id>`, `?section=`): its figures, the tax and the working paper. */
export function CorporateYearScreen(
  props: Readonly<{
    id: string;
    section: CorporateSection;
    onSection: (section: CorporateSection) => void;
  }>,
) {
  return (
    <CorporateGate>
      <YearBody key={props.id} {...props} />
    </CorporateGate>
  );
}
