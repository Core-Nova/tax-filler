import { useRouter } from 'expo-router';
import { type ComponentType, useCallback, useState } from 'react';
import { View } from 'react-native';
import { useLoad } from '../../../../api/query/useLoad';
import { LinkButton, Text } from '../../../../components/ui';
import { useCopy } from '../../../../i18n/useCopy';
import { toHref } from '../../../../platform';
import { useI18n } from '../../../../providers';
import { space } from '../../../../theme/tokens';
import { printHide } from '../../../../web/print';
import { useIsPhone } from '../../components/AreaTabs';
import { FirmFrame, LoadGate } from '../../components/FirmParts';
import { SheetTabBar } from '../../components/SideSheet';
import { useFirm } from '../../hooks/FirmProvider';
import { clientTabHref } from '../../model/clientTabs';
import { titleOf } from '../../model/rows';
import { monthLabel, shiftMonth } from '../../accounting/model/months';
import { useBooksApi } from '../hooks/useBooks';
import { canWriteBooks } from '../model/access';
import { SECTIONS, type Section, parseSection } from '../model/places';
import type { Books } from '../model/workspace';
import { AccountsPanel } from './AccountsPanel';
import { AssetsPanel } from './AssetsPanel';
import { BankPanel } from './BankPanel';
import { BooksGate } from './BookParts';
import { JournalPanel } from './JournalPanel';
import { MonthPanel } from './MonthPanel';
import { ReportsPanel } from './ReportsPanel';
import { RulesPanel } from './RulesPanel';
import { StartBooks } from './StartBooks';
import { ToPostPanel } from './ToPostPanel';
import { YearPanel } from './YearPanel';

interface Place {
  entityId: string;
  month: string;
  section: Section;
  onPlace: (place: { section: Section; month: string }) => void;
}

const PANELS: Record<Section, ComponentType<Readonly<{ books: Books }>>> = {
  month: MonthPanel,
  journal: JournalPanel,
  post: ToPostPanel,
  bank: BankPanel,
  accounts: AccountsPanel,
  assets: AssetsPanel,
  reports: ReportsPanel,
  year: YearPanel,
  rules: RulesPanel,
};

/** The month everything on the page is about, with the ones before and after. */
function MonthSwitch({
  month,
  onMonth,
}: Readonly<{ month: string; onMonth: (m: string) => void }>) {
  const copyOf = useCopy();
  // on a phone the two words fit beside the month, so the head stays one line
  const short = useIsPhone() ? '.short' : '';
  return (
    <View
      {...printHide}
      style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.md }}
    >
      <LinkButton
        testID="books-month-before"
        label={copyOf(`firm.vat.firm.before${short}`)}
        accessibilityLabel={copyOf('firm.vat.firm.before')}
        onPress={() => {
          onMonth(shiftMonth(month, -1));
        }}
      />
      <Text variant="answer" testID="books-month-shown" aria-live="polite">
        {monthLabel(month)}
      </Text>
      <LinkButton
        testID="books-month-after"
        label={copyOf(`firm.vat.firm.after${short}`)}
        accessibilityLabel={copyOf('firm.vat.firm.after')}
        onPress={() => {
          onMonth(shiftMonth(month, 1));
        }}
      />
    </View>
  );
}

function Workspace({
  books,
  section,
  onPlace,
}: Readonly<{ books: Books } & Pick<Place, 'section' | 'onPlace'>>) {
  const copyOf = useCopy();
  const Panel = PANELS[section];
  const { month } = books;
  return (
    <View style={{ flex: 1, gap: space.md }}>
      <MonthSwitch
        month={month}
        onMonth={(next) => {
          onPlace({ section, month: next });
        }}
      />
      <SheetTabBar
        label={copyOf('firm.books.sections')}
        selected={section}
        onSelect={(key) => {
          onPlace({ section: parseSection(key), month });
        }}
        tabs={SECTIONS.map((key) => ({ key, label: copyOf(`firm.books.section.${key}`) }))}
      />
      <Panel key={section} books={books} />
    </View>
  );
}

/** The company and its chart; without a chart the books have not been started and only that is offered. */
function CompanyBooks({ entityId, month, section, onPlace }: Readonly<Place>) {
  const { api: firm, me } = useFirm();
  const api = useBooksApi();
  const copyOf = useCopy();
  const router = useRouter();
  const { lang } = useI18n();
  const [stamp, setStamp] = useState(0);
  const { state, reload } = useLoad(async () => {
    const [entity, chart] = await Promise.all([
      firm.get('entities', entityId),
      api.chart(entityId),
    ]);
    return { entity, chart };
  }, `${lang}:${entityId}`);
  const changed = useCallback(() => {
    setStamp((n) => n + 1);
    reload();
  }, [reload]);
  const go = useCallback(
    (next: Section, to?: string) => {
      onPlace({ section: next, month: to ?? month });
    },
    [onPlace, month],
  );
  const entity = state.status === 'ready' ? state.data.entity : null;
  const clientId = (entity?.data as { clientId?: string } | undefined)?.clientId ?? '';
  const writable = canWriteBooks(me);
  return (
    <FirmFrame
      title={
        entity ? copyOf('firm.books.of', { name: titleOf(entity) }) : copyOf('firm.books.title')
      }
      header={
        clientId ? (
          <View {...printHide}>
            <LinkButton
              align="flex-start"
              testID="books-back"
              label={copyOf('firm.vat.back')}
              onPress={() => {
                router.push(toHref(clientTabHref(clientId, 'accounting', entityId)));
              }}
            />
          </View>
        ) : null
      }
    >
      <LoadGate load={state} onRetry={reload}>
        {({ chart }) =>
          chart.items.length === 0 ? (
            <StartBooks entityId={entityId} writable={writable} onStarted={changed} />
          ) : (
            <Workspace
              section={section}
              onPlace={onPlace}
              books={{
                entityId,
                clientId,
                month,
                chart: chart.items,
                truncated: chart.truncated,
                writable,
                stamp,
                changed,
                go,
              }}
            />
          )
        }
      </LoadGate>
    </FirmFrame>
  );
}

/** The books of one company (`/firm/books/<company>`, `?section=&month=`). */
export function BooksScreen(props: Readonly<Place>) {
  return (
    <BooksGate>
      <CompanyBooks key={props.entityId} {...props} />
    </BooksGate>
  );
}
