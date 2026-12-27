import {
  type ComponentRef,
  type ReactNode,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
} from 'react';
import { type LayoutChangeEvent, ScrollView, View, useWindowDimensions } from 'react-native';
import { Tap, type TapRef, Text } from '../../../components/ui';
import { consume, useKeydown } from '../../../interview/keyboard';
import { useColors } from '../../../providers';
import { breakpoints, radius, space } from '../../../theme/tokens';
import { useCopy } from '../../../i18n/useCopy';
import { selectedProps } from '../../../components/selectedState';

const WIDTH = 480;

export interface TabSpec {
  key: string;
  label: string;
  /** A count shown after the label and spoken with it (`Team, 2 new`). */
  badge?: { text: string; spoken: string };
}

/** Keeps the selected tab of a strip in sight: each tab tells where it is, and the strip scrolls to the selected one. */
function useTabInSight(selected: string) {
  const strip = useRef<ComponentRef<typeof ScrollView>>(null);
  const places = useRef(new Map<string, number>());
  const show = useCallback((key: string) => {
    const x = places.current.get(key);
    if (x !== undefined) strip.current?.scrollTo({ x: Math.max(0, x - space.xl), animated: false });
  }, []);
  useEffect(() => {
    show(selected);
  }, [show, selected]);
  const onPlace = useCallback(
    (key: string, x: number) => {
      places.current.set(key, x);
      if (key === selected) show(key);
    },
    [show, selected],
  );
  return { strip, onPlace };
}

interface TabBarProps {
  tabs: TabSpec[];
  selected: string;
  label: string;
  onSelect: (key: string) => void;
}

/** The tabs themselves; `onPlace` hears where each one stands in its row. */
function TabRow({
  tabs,
  selected,
  label,
  onSelect,
  onPlace,
}: TabBarProps & { onPlace?: (key: string, x: number) => void }) {
  const colors = useColors();
  return (
    <View
      accessibilityRole="tablist"
      accessibilityLabel={label}
      style={{ flexDirection: 'row', gap: space.sm, flexWrap: onPlace ? 'nowrap' : 'wrap' }}
    >
      {tabs.map((tab) => (
        <Tap
          key={tab.key}
          testID={`sheet-tab-${tab.key}`}
          accessibilityRole="tab"
          {...selectedProps(selected === tab.key)}
          {...(tab.badge ? { accessibilityLabel: `${tab.label}, ${tab.badge.spoken}` } : {})}
          {...(onPlace
            ? {
                onLayout: (e: LayoutChangeEvent) => {
                  onPlace(tab.key, e.nativeEvent.layout.x);
                },
              }
            : {})}
          onPress={() => onSelect(tab.key)}
          style={{
            justifyContent: 'center',
            paddingHorizontal: space.md,
            borderBottomWidth: 2,
            borderColor: selected === tab.key ? colors.brand : 'transparent',
          }}
        >
          <Text variant="label" color={selected === tab.key ? colors.brand : colors.textSecondary}>
            {tab.badge ? `${tab.label} (${tab.badge.text})` : tab.label}
          </Text>
        </Tap>
      ))}
    </View>
  );
}

/** On a phone the tabs are one row that scrolls sideways: wrapped into several, they would take the room of the page. */
function TabStrip(props: TabBarProps) {
  const { strip, onPlace } = useTabInSight(props.selected);
  return (
    <ScrollView
      ref={strip}
      horizontal
      showsHorizontalScrollIndicator={false}
      style={{ flexGrow: 0, flexShrink: 0 }}
    >
      <TabRow {...props} onPlace={onPlace} />
    </ScrollView>
  );
}

/** A row of tabs; the same on the record's full screen and in the side sheets. Test ids are `sheet-tab-<key>`. */
export function SheetTabBar(props: TabBarProps) {
  return useWindowDimensions().width < breakpoints.tablet ? (
    <TabStrip {...props} />
  ) : (
    <TabRow {...props} />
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
 * The right side sheet over the wide frame's main area (AF45): title, Close, tabs and a scrolling body. Esc and Close
 * shut it, focus goes to Close on open (and again when `focusKey` changes) and back to the opener on close. It is not
 * modal: the list behind stays usable. Not used on a phone, where the same tabs are a full screen.
 *
 * Why no focus trap (AF47): it is a `complementary` landmark, not a dialog. The person works the list and the record side
 * by side (open the next row, copy a value), so Tab must be able to leave it and `aria-modal` must not hide the list from
 * screen readers. What a dialog needs is kept: Esc closes, focus moves in on open (and when the record changes), and goes
 * back to the element that opened it. Modal pieces (palette, help, shortcuts, drawers) do trap.
 */
export function SideSheet({
  testID,
  title,
  tabs,
  onClose,
  focusKey,
  children,
}: {
  testID: string;
  title: string;
  /** The tab row, already built (`SheetTabBar`). */
  tabs: ReactNode;
  onClose: () => void;
  focusKey: string;
  children: ReactNode;
}) {
  const copyOf = useCopy();
  const colors = useColors();
  const closeRef = useRef<TapRef>(null);
  useFocusReturn();
  useKeydown((e) => {
    if (e.key === 'Escape') {
      consume(e);
      onClose();
    }
  }, true);
  useEffect(() => {
    (closeRef.current as unknown as HTMLElement | null)?.focus?.();
  }, [focusKey]);
  return (
    <View
      testID={testID}
      accessibilityRole="complementary"
      accessibilityLabel={title}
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
          {title}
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
      {tabs}
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ gap: space.md }}>
        {children}
      </ScrollView>
    </View>
  );
}
