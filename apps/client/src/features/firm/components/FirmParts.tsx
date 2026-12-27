import type { ReactNode } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { Area } from '../../../components/buttons';
import { Card, PrimaryButton, Screen, Tap, Text } from '../../../components/ui';
import { useColors } from '../../../providers';
import { radius, size, space } from '../../../theme/tokens';
import { StatusChip } from '../../records/components/PanelParts';
import { useCopy } from '../../../i18n/useCopy';
import type { Load } from '../../../api/query/useLoad';
import type { RecordRow } from '../model/rows';
import { selectedProps } from '../../../components/selectedState';

/** Page frame of a firm screen: a heading and the body, full width on a desktop browser. */
export function FirmFrame({
  title,
  children,
  header,
  scroll,
}: {
  title: string;
  children: ReactNode;
  /** Controls under the heading (search, week switch). */
  header?: ReactNode;
  /**
   * The page scrolls as a whole: for a screen with no list or scroll area of its own. Without it the frame clips what does
   * not fit, and on a phone the foot of the page sits under the tab bar, out of reach.
   */
  scroll?: boolean;
}) {
  return (
    <Screen wide scroll={scroll}>
      <Text variant="title" accessibilityRole="header" aria-level={1} testID="firm-title">
        {title}
      </Text>
      {header}
      {children}
    </Screen>
  );
}

/** Loading and failure states of a screen; `children` gets the data once it is there. */
export function LoadGate<T>({
  load,
  onRetry,
  children,
}: {
  load: Load<T>;
  onRetry: () => void;
  children: (data: T) => ReactNode;
}) {
  const colors = useColors();
  const copyOf = useCopy();
  if (load.status === 'loading') {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator color={colors.brand} accessibilityLabel={copyOf('firm.loading')} />
      </View>
    );
  }
  if (load.status === 'error') {
    return (
      <View style={{ gap: space.md }} testID="firm-error" accessibilityRole="alert">
        <Text>{copyOf('firm.loadFailed')}</Text>
        <PrimaryButton testID="firm-retry" label={copyOf('firm.partialRetry')} onPress={onRetry} />
      </View>
    );
  }
  return <>{children(load.data)}</>;
}

/** Shown in place of a part of a screen whose service did not answer ("try again"). */
export function PartialNote({ onRetry, name }: { onRetry: () => void; name: string }) {
  const colors = useColors();
  const copyOf = useCopy();
  return (
    <View style={{ gap: space.xs }} testID={`partial-${name}`} accessibilityRole="alert">
      <Text color={colors.warning}>{`⚠ ${copyOf('firm.partial')}`}</Text>
      <Tap
        accessibilityRole="button"
        testID={`partial-retry-${name}`}
        onPress={onRetry}
        style={{ justifyContent: 'center', alignSelf: 'flex-start' }}
      >
        <Text variant="label" color={colors.brand}>
          {copyOf('firm.partialRetry')}
        </Text>
      </Tap>
    </View>
  );
}

/** `data-variant` of a row button (AF48): the chip is the small secondary. */
const MARK_SECONDARY_CHIP = { dataSet: { variant: 'secondary' } } as Record<string, unknown>;

/** A small outlined button for the actions of a row. */
export function ChipButton({
  label,
  onPress,
  testID,
  selected,
  disabled,
  accessibilityLabel,
  role = 'button',
}: {
  label: string;
  onPress: () => void;
  testID?: string;
  selected?: boolean;
  disabled?: boolean;
  /** When the spoken name needs more than the chip shows (a grid cell also names its row). */
  accessibilityLabel?: string;
  /** `tab` or `option` where the chips choose one of a set (they then carry aria-selected on the web; a button carries aria-pressed). */
  role?: 'button' | 'tab' | 'option';
}) {
  const colors = useColors();
  return (
    <Tap
      testID={testID}
      accessibilityRole={role}
      {...(accessibilityLabel ? { accessibilityLabel } : {})}
      {...selectedProps(Boolean(selected), disabled, role)}
      disabled={disabled}
      onPress={onPress}
      {...MARK_SECONDARY_CHIP}
      style={{
        // a long label wraps inside the chip instead of pushing the page wider than a phone
        maxWidth: '100%',
        minHeight: size.touchTarget,
        paddingHorizontal: space.lg,
        borderRadius: radius.pill,
        borderWidth: 1.5,
        borderColor: colors.brand,
        backgroundColor: selected ? colors.brandTint : colors.surface,
        justifyContent: 'center',
        opacity: disabled ? 0.5 : 1,
      }}
    >
      <Text variant="label" color={colors.brand}>
        {label}
      </Text>
    </Tap>
  );
}

/** What a screen reader says for a row: all the text the row shows, in order (the visible text must be part of the name). */
export function rowLabel(row: RecordRow): string {
  return [row.title, row.subtitle, row.due, row.statusLabel].filter(Boolean).join(', ');
}

/** A card row: title, second line, due date and status chip; the whole row opens the record when `onOpen` is set. */
export function RowCard({
  row,
  onOpen,
  footer,
}: {
  row: RecordRow;
  onOpen?: () => void;
  footer?: ReactNode;
}) {
  const colors = useColors();
  const body = (
    <View style={{ gap: space.xs }}>
      {/* the trailing spaces keep the visible text readable as one phrase (label in name, WCAG 2.5.3) */}
      <Text variant="answer">{`${row.title} `}</Text>
      {row.subtitle ? (
        <Text variant="caption" color={colors.textSecondary}>
          {`${row.subtitle} `}
        </Text>
      ) : null}
      {row.due ? (
        <Text variant="caption" color={colors.textSecondary}>
          {`${row.due} `}
        </Text>
      ) : null}
      <StatusChip status={{ key: row.statusLabel, label: row.statusLabel, tone: row.tone }} />
    </View>
  );
  return (
    <Area name="row" kind="row">
      <Card>
        {onOpen ? (
          <Tap
            testID={`row-${row.id}`}
            accessibilityRole="button"
            accessibilityLabel={rowLabel(row)}
            onPress={onOpen}
          >
            {body}
          </Tap>
        ) : (
          <View testID={`row-${row.id}`}>{body}</View>
        )}
        {footer}
      </Card>
    </Area>
  );
}
