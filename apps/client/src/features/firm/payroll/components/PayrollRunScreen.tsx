import { type ReactNode, useCallback, useRef, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useLoad } from '../../../../api/query/useLoad';
import { sofiaDay } from '../../../../i18n/dates';
import { useCopy } from '../../../../i18n/useCopy';
import { useI18n } from '../../../../providers';
import { space } from '../../../../theme/tokens';
import { printHide } from '../../../../web/print';
import { MonthHead } from '../../accounting/components/MonthHead';
import { DueText } from '../../accounting/components/Parts';
import { isLate, monthLabel, yearOfMonth } from '../../accounting/model/months';
import { FirmFrame, LoadGate } from '../../components/FirmParts';
import { SheetTabBar } from '../../components/SideSheet';
import type { PayrollCalls } from '../api/payrollApi';
import { usePayrollApi } from '../hooks/usePayroll';
import { checksCount } from '../model/checks';
import {
  RUN_SECTIONS,
  type RunPlace,
  type RunSection,
  type RunWork,
  parseSection,
} from '../model/sections';
import { ComparePanel } from './ComparePanel';
import { DeclarationsPanel } from './DeclarationsPanel';
import { InputsPanel } from './InputsPanel';
import { PaymentsPanel } from './PaymentsPanel';
import { PayrollGate } from './PayrollParts';
import { PayslipsPanel } from './PayslipsPanel';
import { RunChecks } from './RunChecks';
import { RunHistory } from './RunHistory';
import { RunOverview } from './RunOverview';

type MonthRules = Pick<RunWork, 'layout' | 'due'>;

/** The names of the year and the last days of the month; without an answer the month is still shown, with less said. */
async function rulesOf(api: PayrollCalls, month: string): Promise<MonthRules> {
  const [layout, due] = await Promise.all([
    api.layout(yearOfMonth(month)).catch(() => null),
    api.due(month).catch(() => null),
  ]);
  return { layout, due: due?.items ?? [] };
}

/** The month and its rules. The rules are read once, the month after every change. */
function useRun(id: string) {
  const api = usePayrollApi();
  const { lang } = useI18n();
  const [stamp, setStamp] = useState(0);
  const rules = useRef<MonthRules | null>(null);
  const load = useLoad(async () => {
    const view = await api.view(id);
    rules.current ??= await rulesOf(api, view.run.data.period);
    return { view, ...rules.current };
  }, `${lang}:${id}`);
  const { reload: again } = load;
  const reload = useCallback(() => {
    setStamp((n) => n + 1);
    again();
  }, [again]);
  return { state: load.state, reload, stamp };
}

function sectionBody(work: RunWork): ReactNode {
  switch (work.place.section) {
    case 'payslips':
      return <PayslipsPanel work={work} />;
    case 'checks':
      return <RunChecks work={work} />;
    case 'declarations':
      return <DeclarationsPanel work={work} />;
    case 'payments':
      return <PaymentsPanel work={work} />;
    case 'compare':
      return <ComparePanel work={work} />;
    case 'history':
      return <RunHistory work={work} />;
    default:
      return <RunOverview work={work} />;
  }
}

function Workspace({ work }: Readonly<{ work: RunWork }>) {
  const copyOf = useCopy();
  const { view, due, place, go } = work;
  const blockers = checksCount(view);
  const first = due[0] ?? null;
  const badge = {
    text: String(blockers),
    spoken: copyOf('firm.payroll.blockers', { n: String(blockers) }),
  };
  return (
    <View style={{ flex: 1, gap: space.md }}>
      <MonthHead scope="payroll" month={view.run}>
        <View {...printHide} style={{ flexShrink: 1 }}>
          <DueText
            due={first}
            late={isLate(first, view.run.status.key, sofiaDay(new Date()))}
            testID="payroll-due"
          />
        </View>
      </MonthHead>
      <SheetTabBar
        label={copyOf('firm.vat.sections')}
        selected={place.section}
        onSelect={(key) => {
          go({ section: parseSection(key) });
        }}
        tabs={RUN_SECTIONS.map((key) => ({
          key,
          label: copyOf(`firm.payroll.section.${key}`),
          ...(key === 'checks' && blockers > 0 ? { badge } : {}),
        }))}
      />
      {place.section === 'inputs' ? (
        <InputsPanel work={work} />
      ) : (
        <ScrollView contentContainerStyle={{ gap: space.md, paddingBottom: space.xl }}>
          {sectionBody(work)}
        </ScrollView>
      )}
    </View>
  );
}

interface ScreenProps {
  id: string;
  section: RunSection;
  onSection: (section: RunSection) => void;
}

function RunBody({ id, section, onSection }: Readonly<ScreenProps>) {
  const copyOf = useCopy();
  const { state, reload, stamp } = useRun(id);
  const [inside, setInside] = useState<Omit<RunPlace, 'section'>>({});
  const go = useCallback(
    ({ section: next, ...rest }: RunPlace) => {
      setInside(rest);
      onSection(next);
    },
    [onSection],
  );
  const title =
    state.status === 'ready'
      ? copyOf('firm.payroll.month.title', {
          month: monthLabel(state.data.view.run.data.period),
        })
      : copyOf('firm.payroll.title');
  return (
    <FirmFrame title={title}>
      <LoadGate load={state} onRetry={reload}>
        {(data) => (
          <Workspace work={{ ...data, place: { section, ...inside }, go, reload, stamp }} />
        )}
      </LoadGate>
    </FirmFrame>
  );
}

/** One payroll month of an employer (`/firm/payroll/<id>`, `?section=`): from the numbers to the payslips, checks and declarations. */
export function PayrollRunScreen(props: Readonly<ScreenProps>) {
  return (
    <PayrollGate>
      <RunBody key={props.id} {...props} />
    </PayrollGate>
  );
}
