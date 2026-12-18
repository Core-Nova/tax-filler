import type { RecordType } from '@taxfiller/api-types';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { Tap, type TapRef, Text } from '../../../components/ui';
import { consume, useKeydown } from '../../../interview/keyboard';
import { useColors } from '../../../providers';
import { radius, space } from '../../../theme/tokens';
import { fieldsFor } from '../model/recordFields';
import { SHEET_TABS, type SheetTab, type SheetTarget } from '../model/recordSheet';
import { eventTypeOf, isAbout } from '../model/live';
import { useLiveRefresh } from '../hooks/FirmLive';
import { useCopy } from '../hooks/useCopy';
import { useRecord } from '../hooks/useRecord';
import { LoadGate } from './FirmParts';
import { CommentsTab, DetailsTab, HistoryTab, HowTab, type SheetData } from './RecordSheetTabs';

const WIDTH = 480;

function TabBar({ tab, onTab }: { tab: SheetTab; onTab: (tab: SheetTab) => void }) {
  const copyOf = useCopy();
  const colors = useColors();
  return (
    <View
      accessibilityRole="tablist"
      accessibilityLabel={copyOf('firm.sheet.tabs')}
      style={{ flexDirection: 'row', gap: space.sm, flexWrap: 'wrap' }}
    >
      {SHEET_TABS.map((key) => (
        <Tap
          key={key}
          testID={`sheet-tab-${key}`}
          accessibilityRole="tab"
          accessibilityState={{ selected: tab === key }}
          onPress={() => onTab(key)}
          style={{
            justifyContent: 'center',
            paddingHorizontal: space.md,
            borderBottomWidth: 2,
            borderColor: tab === key ? colors.brand : 'transparent',
          }}
        >
          <Text variant="label" color={tab === key ? colors.brand : colors.textSecondary}>
            {copyOf(`firm.sheet.tab.${key}`)}
          </Text>
        </Tap>
      ))}
    </View>
  );
}

function TabPanel({ tab, data }: { tab: SheetTab; data: SheetData }) {
  const { type, record } = data;
  if (tab === 'comments') return <CommentsTab type={type} id={record.id} />;
  if (tab === 'history') return <HistoryTab data={data} />;
  if (tab === 'how') return <HowTab record={record} />;
  return <DetailsTab data={data} />;
}

function SheetBody({
  type,
  id,
  tab,
  onClose,
}: {
  type: RecordType;
  id: string;
  tab: SheetTab;
  onClose: () => void;
}) {
  const loaded = useRecord(type, id, onClose);
  useLiveRefresh(loaded.reload, [eventTypeOf(type) ?? type], (event) => isAbout(event, type, id));
  return (
    <LoadGate load={loaded.state} onRetry={loaded.reload}>
      {({ record, history }) => (
        <TabPanel
          tab={tab}
          data={{
            type,
            record,
            history,
            fields: fieldsFor(type, record),
            onSave: loaded.onSave,
            onAction: loaded.onAction,
            onReload: loaded.reload,
          }}
        />
      )}
    </LoadGate>
  );
}

/** Remembers the element that had focus when the sheet opened and gives focus back to it when the sheet goes. */
function useFocusReturn() {
  const opener = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    if (typeof document !== 'undefined') opener.current = document.activeElement as HTMLElement;
    return () => {
      const el = opener.current;
      if (el && typeof el.focus === 'function' && el.isConnected) el.focus();
    };
  }, []);
}

/**
 * A record in a right side sheet over the wide workspace frame (AF45). The list behind stays mounted and visible; the
 * sheet's address is the list's address with `record=<type>:<id>`. Esc and Close shut it and focus returns to the row
 * that opened it. Switching to another row keeps the sheet and loads the other record.
 */
export function RecordSheet({ target, onClose }: { target: SheetTarget; onClose: () => void }) {
  const copyOf = useCopy();
  const colors = useColors();
  const [tab, setTab] = useState<SheetTab>('details');
  const closeRef = useRef<TapRef>(null);
  useFocusReturn();
  useKeydown((e) => {
    if (e.key === 'Escape') {
      consume(e);
      onClose();
    }
  }, true);
  useEffect(() => {
    setTab('details');
    (closeRef.current as unknown as HTMLElement | null)?.focus?.();
  }, [target.type, target.id]);
  return (
    <View
      testID="record-sheet"
      accessibilityRole="complementary"
      accessibilityLabel={copyOf('firm.sheet.label')}
      style={{
        position: 'absolute',
        top: 0,
        right: 0,
        bottom: 0,
        width: WIDTH,
        maxWidth: '90%',
        padding: space.lg,
        gap: space.md,
        backgroundColor: colors.surface,
        borderLeftWidth: 1,
        borderColor: colors.border,
        borderTopLeftRadius: radius.input,
      }}
    >
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Text variant="title" accessibilityRole="header" aria-level={2}>
          {copyOf('firm.sheet.label')}
        </Text>
        <Tap
          ref={closeRef}
          testID="sheet-close"
          accessibilityRole="button"
          accessibilityLabel={copyOf('firm.sheet.close')}
          onPress={onClose}
          style={{ justifyContent: 'center', paddingHorizontal: space.md }}
        >
          <Text variant="label" color={colors.brand}>
            {copyOf('firm.sheet.close')}
          </Text>
        </Tap>
      </View>
      <TabBar tab={tab} onTab={setTab} />
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ gap: space.md }}>
        <SheetBody
          key={`${target.type}:${target.id}`}
          type={target.type}
          id={target.id}
          tab={tab}
          onClose={onClose}
        />
      </ScrollView>
    </View>
  );
}
