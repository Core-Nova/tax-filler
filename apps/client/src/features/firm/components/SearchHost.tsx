import { useCallback, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Platform, View } from 'react-native';
import { Tap, Text } from '../../../components/ui';
import { consume, useKeydown } from '../../../interview/keyboard';
import { useColors } from '../../../providers';
import { space } from '../../../theme/tokens';
import { useFocusTrap } from '../../../web/focusTrap';
import { useCopy } from '../../../i18n/useCopy';
import { type PaletteGroup, remember } from '../model/palette';
import type { CreateFlow } from '../model/quickCreate';
import { CreateDialog } from './CreateDialog';
import { SearchOverlay } from './SearchOverlay';

const DIALOG_ID = 'search-dialog';
const findDialog = () =>
  typeof document === 'undefined' ? null : document.getElementById(DIALOG_ID);

const isSearchKey = (e: KeyboardEvent) => (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k';

/** Remembers the element that had focus when the palette opened and gives focus back to it when it closes. */
function useFocusReturn(open: boolean) {
  const opener = useRef<HTMLElement | null>(null);
  const was = useRef(false);
  if (open && !was.current && typeof document !== 'undefined') {
    opener.current = document.activeElement as HTMLElement | null;
  }
  useEffect(() => {
    if (was.current && !open) {
      const el = opener.current;
      if (el && typeof el.focus === 'function' && el.isConnected) el.focus();
    }
    was.current = open;
  }, [open]);
}

/** The palette button above the tabs (Ctrl+K or Cmd+K on the web) and the palette over everything while it is open (AF46). */
export function SearchHost({
  children,
  topBar = false,
  leading = null,
  commandsSignal = 0,
}: {
  children: ReactNode;
  /** The wide frame (AF44): the entry point is a search field in a top bar with a border, not a text button. */
  topBar?: boolean;
  /** Controls placed before the search entry point in the top bar (the Updates opener of the wide frame). */
  leading?: ReactNode;
  /** A counter: each increase opens the palette on Commands (the N shortcut of the frame). */
  commandsSignal?: number;
}) {
  const copyOf = useCopy();
  const colors = useColors();
  const [open, setOpen] = useState(false);
  const [recents, setRecents] = useState<string[]>([]);
  const [only, setOnly] = useState<PaletteGroup | null>(null);
  const openAll = useCallback(() => {
    setOnly(null);
    setOpen(true);
  }, []);
  useEffect(() => {
    if (commandsSignal === 0) return;
    setOnly('commands');
    setOpen(true);
  }, [commandsSignal]);
  const close = useCallback(() => setOpen(false), []);
  const [creating, setCreating] = useState<CreateFlow | null>(null);
  const endCreate = useCallback(() => {
    setCreating(null);
  }, []);
  const picked = useCallback((id: string) => setRecents((r) => remember(r, id)), []);
  useFocusReturn(open || creating !== null);
  useFocusTrap(findDialog, open); // the palette is modal (aria-modal): Tab stays inside until Esc
  useKeydown((e) => {
    if (isSearchKey(e)) {
      consume(e);
      openAll();
    } else if (open && e.key === 'Escape') {
      consume(e);
      close();
    }
  }, true);
  return (
    <View style={{ flex: 1 }}>
      <View
        style={{
          flexDirection: 'row',
          justifyContent: 'flex-end',
          alignItems: 'center',
          paddingHorizontal: space.md,
          backgroundColor: colors.surface,
          ...(topBar
            ? { borderBottomWidth: 1, borderColor: colors.border, paddingVertical: space.sm }
            : {}),
        }}
      >
        {leading}
        <Tap
          testID="search-open"
          accessibilityRole="search"
          accessibilityLabel={copyOf('firm.search.open')}
          onPress={openAll}
          style={{ justifyContent: 'center', paddingHorizontal: space.md }}
        >
          <Text variant="label" color={colors.brand}>
            {Platform.OS === 'web' && topBar
              ? copyOf('firm.search.openKeys')
              : copyOf('firm.search.open')}
          </Text>
        </Tap>
      </View>
      <View style={{ flex: 1 }}>{children}</View>
      {open ? (
        <View
          testID="search-overlay"
          nativeID={DIALOG_ID}
          role="dialog"
          aria-modal
          accessibilityLabel={copyOf('firm.palette.title')}
          style={{
            position: 'absolute',
            top: 0,
            right: 0,
            bottom: 0,
            left: 0,
            backgroundColor: colors.background,
          }}
        >
          <SearchOverlay
            onClose={close}
            recents={recents}
            onPicked={picked}
            only={only}
            onCreate={setCreating}
          />
        </View>
      ) : null}
      {creating ? <CreateDialog flow={creating} onClose={endCreate} /> : null}
    </View>
  );
}
