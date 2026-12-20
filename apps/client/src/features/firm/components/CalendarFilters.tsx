import { View } from 'react-native';
import { Tap, Text } from '../../../components/ui';
import { useColors } from '../../../providers';
import { radius, size, space } from '../../../theme/tokens';
import { useCopy } from '../../../i18n/useCopy';
import { CALENDAR_LAYERS, type CalendarLayer, type CalendarScope } from '../model/calendar';

/** How many filters differ from the default: the firm's calendar with every layer shown. A hidden layer counts one. */
export function activeFilters(scope: CalendarScope, layers: CalendarLayer[]): number {
  const hidden = CALENDAR_LAYERS.filter((layer) => !layers.includes(layer)).length;
  return hidden + (scope === 'firm' ? 0 : 1);
}

/**
 * The one "Filters" button of the phone calendar: it opens and closes the view, scope and layer controls below it,
 * says whether they are open and how many filters are active (the count is in the spoken name too).
 */
export function FiltersToggle({
  open,
  active,
  onPress,
}: Readonly<{
  open: boolean;
  active: number;
  onPress: () => void;
}>) {
  const copyOf = useCopy();
  const colors = useColors();
  const name =
    active > 0
      ? copyOf('firm.cal.filtersActive', { n: String(active) })
      : copyOf('firm.cal.filters');
  return (
    <Tap
      testID="cal-filters"
      accessibilityRole="button"
      accessibilityLabel={name}
      accessibilityState={{ expanded: open }}
      aria-expanded={open}
      onPress={onPress}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        alignSelf: 'flex-start',
        gap: space.sm,
        minHeight: size.touchTarget,
        paddingHorizontal: space.lg,
        borderRadius: radius.pill,
        borderWidth: 1.5,
        borderColor: colors.brand,
        backgroundColor: open ? colors.brandTint : colors.surface,
      }}
    >
      <Text variant="label" color={colors.brand}>
        {copyOf('firm.cal.filters')}
      </Text>
      {active > 0 ? (
        <View
          testID="cal-filters-count"
          style={{
            minWidth: 24,
            paddingHorizontal: space.sm,
            borderRadius: radius.pill,
            backgroundColor: colors.brand,
            alignItems: 'center',
          }}
        >
          <Text variant="caption" color={colors.surface} aria-hidden>
            {String(active)}
          </Text>
        </View>
      ) : null}
    </Tap>
  );
}
