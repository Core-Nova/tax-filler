import { useCallback, useMemo, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { PrimaryButton, Text } from '../../../components/ui';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import { useCalendarView } from '../hooks/useCalendarView';
import { useCopy } from '../../../i18n/useCopy';
import { useNarrow } from '../hooks/useNarrow';
import { useLiveRefresh } from '../hooks/FirmLive';
import { useFirm } from '../hooks/FirmProvider';
import { useDirectory } from '../hooks/useDirectory';
import {
  CALENDAR_LAYERS,
  type CalendarLayer,
  type CalendarQuery,
  type CalendarScope,
  type CalendarView as View_,
  toggleLayer,
  weekDays,
} from '../model/calendar';
import { addDays, isoWeekOf, mondayOf } from '../../../i18n/dates';
import { FiltersToggle, activeFilters } from './CalendarFilters';
import { AgendaList, WeekGrid } from './CalendarLists';
import { ChipButton } from './FirmParts';
import { MeetingPanel } from './MeetingPanel';
import type { Panel } from '../model/calendarPanel';

type Mode = 'week' | 'agenda';
/** What the side panel shows: nothing, a new meeting form on a day, or one meeting. */

function Switches(props: {
  mode: Mode;
  scope: CalendarScope;
  layers: CalendarLayer[];
  onMode: (mode: Mode) => void;
  onScope: (scope: CalendarScope) => void;
  onLayer: (layer: CalendarLayer) => void;
  /** On a phone the view switch stays and scope and layers show only when this is set (the Filters panel). */
  folded?: { open: boolean };
}) {
  const copyOf = useCopy();
  const colors = useColors();
  const { mode, scope, layers, folded } = props;
  const showFilters = !folded || folded.open;
  return (
    <View style={{ gap: space.sm }}>
      <View
        accessibilityRole="radiogroup"
        accessibilityLabel={copyOf('firm.cal.viewLabel')}
        style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}
      >
        {(['week', 'agenda'] as const).map((m) => (
          <ChipButton
            key={m}
            testID={`cal-mode-${m}`}
            label={copyOf(`firm.cal.view.${m}`)}
            selected={mode === m}
            onPress={() => props.onMode(m)}
          />
        ))}
        {(showFilters ? (['firm', 'me'] as const) : []).map((s) => (
          <ChipButton
            key={s}
            testID={`cal-scope-${s}`}
            label={copyOf(`firm.cal.scope.${s}`)}
            selected={scope === s}
            onPress={() => props.onScope(s)}
          />
        ))}
      </View>
      {showFilters ? (
        <View
          accessibilityRole="group"
          accessibilityLabel={copyOf('firm.cal.layersLabel')}
          style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, alignItems: 'center' }}
        >
          <Text variant="label" color={colors.textSecondary}>
            {copyOf('firm.cal.layersLabel')}
          </Text>
          {CALENDAR_LAYERS.map((layer) => (
            <ChipButton
              key={layer}
              testID={`cal-layer-${layer}`}
              label={copyOf(`firm.cal.layer.${layer}`)}
              selected={layers.includes(layer)}
              onPress={() => props.onLayer(layer)}
            />
          ))}
        </View>
      ) : null}
    </View>
  );
}

function WeekBar(props: {
  week: string;
  isCurrent: boolean;
  onPrev: () => void;
  onNext: () => void;
  onToday: () => void;
}) {
  const copyOf = useCopy();
  const colors = useColors();
  return (
    <>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, alignItems: 'center' }}>
        <ChipButton
          testID="week-prev"
          label={`‹ ${copyOf('firm.calendar.prev')}`}
          onPress={props.onPrev}
        />
        <ChipButton
          testID="week-next"
          label={`${copyOf('firm.calendar.next')} ›`}
          onPress={props.onNext}
        />
        {props.isCurrent ? null : (
          <ChipButton
            testID="week-today"
            label={copyOf('firm.calendar.thisWeek')}
            onPress={props.onToday}
          />
        )}
      </View>
      <Text variant="label" color={colors.textSecondary} testID="week-label">
        {copyOf('firm.calendar.week', { week: props.week })}
      </Text>
    </>
  );
}

/**
 * The firm and personal calendar of one week (AF16): meetings, deadlines and absences as layers that can be switched,
 * as a week of seven days or as an agenda; a meeting opens in a panel, a new one starts from the button or a day.
 */
export function CalendarBoard({ today, first }: { today: string; first: View_ }) {
  const copyOf = useCopy();
  const colors = useColors();
  const { lang } = useI18n();
  const directory = useDirectory();
  const { me } = useFirm();
  const [offset, setOffset] = useState(0);
  // a phone starts on the agenda (only the days with something); the week of seven cells stays one tap away
  const narrow = useNarrow();
  const [mode, setMode] = useState<Mode>(narrow ? 'agenda' : 'week');
  const [scope, setScope] = useState<CalendarScope>('firm');
  const [layers, setLayers] = useState<CalendarLayer[]>([...CALENDAR_LAYERS]);
  const [panel, setPanel] = useState<Panel>(null);
  // on a phone the switches fold into one Filters button (closed until asked for)
  const [filtersOpen, setFiltersOpen] = useState(false);
  const monday = addDays(mondayOf(today), offset * 7);
  const query: CalendarQuery = { from: monday, to: addDays(monday, 6), scope, layers };
  const firstQuery: CalendarQuery = {
    from: mondayOf(today),
    to: addDays(mondayOf(today), 6),
    scope: 'firm',
    layers: [...CALENDAR_LAYERS],
  };
  const { view, loading, failed, reload } = useCalendarView(query, firstQuery, first);
  useLiveRefresh(reload, ['job', 'deadline', 'meeting', 'absence']);
  const days = useMemo(() => weekDays(monday), [monday]);
  const onLayer = useCallback(
    (layer: CalendarLayer) => setLayers((l) => toggleLayer(l, layer)),
    [],
  );
  const open = useCallback((id: string) => setPanel({ kind: 'meeting', id }), []);
  const changed = useCallback(() => {
    setPanel(null);
    reload();
  }, [reload]);
  const lists = { items: view.items, days, today, lang, directory, onOpen: open };
  // on a phone an open meeting takes the whole screen (the form or the answer buttons first, no scrolling to find them)
  const focused = narrow && panel !== null;
  const folded = narrow ? { folded: { open: filtersOpen } } : {};
  return (
    <ScrollView
      style={{ flex: 1 }}
      contentContainerStyle={{ gap: space.md, paddingBottom: space.xl }}
      keyboardShouldPersistTaps="handled"
      testID="calendar-board"
    >
      {focused ? null : (
        <>
          {narrow ? (
            <FiltersToggle
              open={filtersOpen}
              active={activeFilters(scope, layers)}
              onPress={() => {
                setFiltersOpen((o) => !o);
              }}
            />
          ) : null}
          <Switches
            mode={mode}
            scope={scope}
            layers={layers}
            onMode={setMode}
            onScope={setScope}
            onLayer={onLayer}
            {...folded}
          />
          <WeekBar
            week={isoWeekOf(monday)}
            isCurrent={offset === 0}
            onPrev={() => setOffset((o) => o - 1)}
            onNext={() => setOffset((o) => o + 1)}
            onToday={() => setOffset(0)}
          />
          <PrimaryButton
            testID="cal-new"
            label={copyOf('firm.cal.new')}
            onPress={() => setPanel({ kind: 'new', day: days.includes(today) ? today : monday })}
          />
        </>
      )}
      {failed ? (
        <Text color={colors.error} accessibilityRole="alert" testID="cal-failed">
          {copyOf('firm.reload')}
        </Text>
      ) : null}
      {panel ? (
        <MeetingPanel
          panel={panel}
          directory={directory}
          mine={me.memberId}
          onDone={changed}
          onClose={() => setPanel(null)}
        />
      ) : null}
      {focused ? null : (
        <View accessibilityLiveRegion="polite" style={{ opacity: loading ? 0.6 : 1 }}>
          {mode === 'week' ? <WeekGrid {...lists} /> : <AgendaList {...lists} />}
        </View>
      )}
    </ScrollView>
  );
}
