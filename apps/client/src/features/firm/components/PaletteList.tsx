import { Platform, type ViewProps, View } from 'react-native';
import { Tap, Text } from '../../../components/ui';
import { useColors } from '../../../providers';
import { radius, space } from '../../../theme/tokens';
import { useCopy } from '../../../i18n/useCopy';
import { optionName, type PaletteEntry, type PaletteGroup } from '../model/palette';

/** `listbox` is a web role that React Native's `Role` type leaves out; the DOM gets it as is. */
const LISTBOX = { role: 'listbox' } as unknown as ViewProps;
export const LIST_ID = 'palette-listbox';
export const optionId = (entry: PaletteEntry) => `palette-opt-${entry.testId}`;

function Option({
  entry,
  active,
  recent,
  onPick,
}: {
  entry: PaletteEntry;
  active: boolean;
  recent: boolean;
  onPick: (entry: PaletteEntry) => void;
}) {
  const colors = useColors();
  const copyOf = useCopy();
  const disabled = entry.action.kind === 'none';
  const detail = [entry.detail, recent ? copyOf('firm.palette.recent') : null].filter(
    (d): d is string => Boolean(d),
  );
  return (
    <Tap
      testID={entry.testId}
      nativeID={optionId(entry)}
      role="option"
      // on the web the name comes from the option's own text (the hint is hidden from it), so it always matches
      // what is drawn (WCAG 2.5.3); native screen readers get the label and the second line
      accessibilityLabel={Platform.OS === 'web' ? undefined : optionName(entry, detail)}
      aria-selected={active}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={() => onPick(entry)}
      style={{
        paddingHorizontal: space.md,
        justifyContent: 'center',
        borderRadius: radius.input,
        backgroundColor: active ? colors.brandTint : 'transparent',
      }}
    >
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: space.md }}>
        <Text variant="answer" style={{ flexShrink: 1 }}>
          {entry.label}
        </Text>
        {entry.hint && Platform.OS === 'web' ? (
          <Text
            variant="caption"
            color={colors.textSecondary}
            aria-hidden
            testID={`${entry.testId}-hint`}
          >
            {entry.hint}
          </Text>
        ) : null}
      </View>
      {detail.length > 0 ? (
        <Text variant="caption" color={colors.textSecondary}>
          {detail.join(' · ')}
        </Text>
      ) : null}
      {disabled ? (
        <Text variant="caption" color={colors.textSecondary}>
          {copyOf('firm.search.noScreen')}
        </Text>
      ) : null}
    </Tap>
  );
}

/** The listbox of the palette: Records, Pages and Commands as groups of options; the active one is highlighted. */
export function PaletteList({
  groups,
  active,
  recents,
  onPick,
}: {
  groups: { group: PaletteGroup; entries: PaletteEntry[] }[];
  active: PaletteEntry | undefined;
  recents: string[];
  onPick: (entry: PaletteEntry) => void;
}) {
  const colors = useColors();
  const copyOf = useCopy();
  return (
    <View
      nativeID={LIST_ID}
      testID="palette-list"
      {...LISTBOX}
      accessibilityLabel={copyOf('firm.palette.listLabel')}
      style={{ gap: space.md }}
    >
      {groups.map(({ group, entries }) => (
        <View
          key={group}
          testID={`palette-group-${group}`}
          role="group"
          accessibilityLabel={copyOf(`firm.palette.group.${group}`)}
          style={{ gap: space.xs }}
        >
          <Text variant="caption" color={colors.textSecondary} aria-hidden>
            {copyOf(`firm.palette.group.${group}`)}
          </Text>
          {entries.map((entry) => (
            <Option
              key={entry.id}
              entry={entry}
              active={entry.id === active?.id}
              recent={recents.includes(entry.id)}
              onPick={onPick}
            />
          ))}
        </View>
      ))}
    </View>
  );
}
