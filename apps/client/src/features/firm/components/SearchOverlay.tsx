import { useRouter } from 'expo-router';
import { toHref } from '../../../platform';
import { useCallback, useEffect, useState } from 'react';
import type { TextInputProps } from 'react-native';
import { ActivityIndicator, ScrollView, View } from 'react-native';
import { Field, LinkButton, Screen, Text } from '../../../components/ui';
import { consume, isOtherControl, isPlainEnter, useKeydown } from '../../../interview/keyboard';
import { useColors } from '../../../providers';
import { space } from '../../../theme/tokens';
import { useCopy } from '../../../i18n/useCopy';
import { useOpenRecord } from '../hooks/useOpenRecord';
import { usePaletteEntries } from '../hooks/usePaletteEntries';
import { useSearch } from '../hooks/useSearch';
import { type PaletteEntry, type PaletteGroup, moveActive } from '../model/palette';
import type { CreateFlow } from '../model/quickCreate';
import { canSearch } from '../model/search';
import { PartialNote } from './FirmParts';
import { LIST_ID, PaletteList, optionId } from './PaletteList';

/** The combobox attributes of the field: it controls the listbox and names the active option. */
function comboProps(expanded: boolean, active: PaletteEntry | undefined): TextInputProps {
  const props: Record<string, unknown> = {
    role: 'combobox',
    'aria-expanded': expanded,
    'aria-controls': LIST_ID,
    'aria-autocomplete': 'list',
    'aria-activedescendant': active ? optionId(active) : undefined,
  };
  return props as TextInputProps;
}

/** Keeps the active option in view while the arrows move it (the web only; a no-op without a DOM). */
function useScrollActive(active: PaletteEntry | undefined) {
  useEffect(() => {
    if (!active || typeof document === 'undefined') return;
    document.getElementById(optionId(active))?.scrollIntoView?.({ block: 'nearest' });
  }, [active]);
}

/**
 * The command palette of the firm workspace (AF46): one field over records (`GET /api/firm/v1/search`), pages and
 * commands the member may use. Arrows move, Enter runs, Esc (in `SearchHost`) closes; picking an entry closes the
 * palette and goes to the page, opens the record (the side sheet in the frame), runs the command's screen or opens its
 * create dialog.
 */
export function SearchOverlay({
  onClose,
  recents = [],
  onPicked = () => undefined,
  only = null,
  onCreate = () => undefined,
}: {
  onClose: () => void;
  /** Opens a create dialog (a "New …" command); the palette closes first. */
  onCreate?: (flow: CreateFlow) => void;
  /** Entry ids picked before, newest first: listed first in their group. */
  recents?: string[];
  onPicked?: (id: string) => void;
  /** Show one group only (the N shortcut opens the palette on Commands). */
  only?: PaletteGroup | null;
}) {
  const router = useRouter();
  const openRecord = useOpenRecord();
  const copyOf = useCopy();
  const colors = useColors();
  const [text, setText] = useState('');
  const [activeAt, setActiveAt] = useState(0);
  const search = useSearch(text);
  const result = search.state.status === 'ready' ? search.state.result : null;
  const { groups, flat } = usePaletteEntries(text, result, recents, only);
  const active = flat[Math.max(0, Math.min(activeAt, flat.length - 1))];
  useScrollActive(active);
  const back = useCallback(() => {
    onClose();
    return true;
  }, [onClose]);
  const run = useCallback(
    (entry: PaletteEntry) => {
      const { action } = entry;
      if (action.kind === 'none') return;
      onPicked(entry.id);
      onClose();
      if (action.kind === 'go') router.push(toHref(action.href));
      else if (action.kind === 'create') onCreate(action.flow);
      else openRecord(action.type, action.id);
    },
    [router, openRecord, onClose, onPicked, onCreate],
  );
  useKeydown((e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      consume(e);
      setActiveAt(
        moveActive(
          flat.indexOf(active as PaletteEntry),
          e.key === 'ArrowDown' ? 1 : -1,
          flat.length,
        ),
      );
    } else if (isPlainEnter(e) && active && !isOtherControl(e.target)) {
      consume(e);
      run(active);
    }
  }, true);
  return (
    <Screen wide onBack={back}>
      <Text variant="title" accessibilityRole="header" aria-level={2} testID="search-title">
        {copyOf('firm.palette.title')}
      </Text>
      <Field
        testID="search-input"
        label={copyOf('firm.palette.label')}
        hint={copyOf('firm.palette.hint')}
        value={text}
        onChangeText={(value) => {
          setText(value);
          setActiveAt(0);
        }}
        autoFocus
        autoCapitalize="none"
        returnKeyType="search"
        {...comboProps(flat.length > 0, active)}
      />
      <View testID="palette-status" role="status" aria-live="polite">
        <Text variant="caption" color={colors.textSecondary}>
          {copyOf('firm.palette.count', { count: String(flat.length) })}
        </Text>
      </View>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ gap: space.sm }}>
        {search.state.status === 'loading' ? (
          <ActivityIndicator color={colors.brand} accessibilityLabel={copyOf('firm.loading')} />
        ) : null}
        {search.state.status === 'error' ? (
          <View testID="search-error" accessibilityRole="alert" style={{ gap: space.xs }}>
            <Text color={colors.error}>{copyOf('firm.search.failed')}</Text>
            <LinkButton
              testID="search-retry"
              align="flex-start"
              label={copyOf('firm.partialRetry')}
              onPress={search.retry}
            />
          </View>
        ) : null}
        {result?.partial?.includes('search') ? (
          <PartialNote name="search" onRetry={search.retry} />
        ) : null}
        {result &&
        canSearch(text) &&
        result.items.length === 0 &&
        !result.partial?.includes('search') ? (
          <Text testID="search-none" color={colors.textSecondary}>
            {copyOf('firm.search.none')}
          </Text>
        ) : null}
        <PaletteList groups={groups} active={active} recents={recents} onPick={run} />
      </ScrollView>
      <LinkButton testID="search-close" label={copyOf('firm.search.close')} onPress={onClose} />
    </Screen>
  );
}
