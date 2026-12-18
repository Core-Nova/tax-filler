import { useCallback, useState } from 'react';
import type { ReactNode } from 'react';
import { Platform, View } from 'react-native';
import { Tap, Text } from '../../../components/ui';
import { consume, useKeydown } from '../../../interview/keyboard';
import { useColors } from '../../../providers';
import { space } from '../../../theme/tokens';
import { useCopy } from '../hooks/useCopy';
import { SearchOverlay } from './SearchOverlay';

const isSearchKey = (e: KeyboardEvent) => (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k';

/** The search button above the tabs (Ctrl+K or Cmd+K on the web) and the search over everything while it is open. */
export function SearchHost({
  children,
  topBar = false,
  leading = null,
}: {
  children: ReactNode;
  /** The wide frame (AF44): the entry point is a search field in a top bar with a border, not a text button. */
  topBar?: boolean;
  /** Controls placed before the search entry point in the top bar (the Updates opener of the wide frame). */
  leading?: ReactNode;
}) {
  const copyOf = useCopy();
  const colors = useColors();
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  useKeydown((e) => {
    if (isSearchKey(e)) {
      consume(e);
      setOpen(true);
    } else if (open && e.key === 'Escape') {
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
          onPress={() => setOpen(true)}
          style={{ justifyContent: 'center', paddingHorizontal: space.md }}
        >
          <Text variant="label" color={colors.brand}>
            {Platform.OS === 'web' ? copyOf('firm.search.openKeys') : copyOf('firm.search.open')}
          </Text>
        </Tap>
      </View>
      <View style={{ flex: 1 }}>{children}</View>
      {open ? (
        <View
          testID="search-overlay"
          style={{
            position: 'absolute',
            top: 0,
            right: 0,
            bottom: 0,
            left: 0,
            backgroundColor: colors.background,
          }}
        >
          <SearchOverlay onClose={close} />
        </View>
      ) : null}
    </View>
  );
}
