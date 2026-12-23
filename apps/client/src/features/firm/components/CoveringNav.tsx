import { View } from 'react-native';
import { Card, SecondaryButton, Tap, Text } from '../../../components/ui';
import { selectedProps } from '../../../components/selectedState';
import { formatDate } from '../../../i18n/dates';
import { useCopy } from '../../../i18n/useCopy';
import { useColors, useI18n } from '../../../providers';
import { radius, space } from '../../../theme/tokens';
import { type CoveringRow, coveringHref } from '../model/covering';

/** The visible line and the spoken label of one covered colleague. */
function useRowText(row: CoveringRow) {
  const copyOf = useCopy();
  const { lang } = useI18n();
  const until = formatDate(row.until, lang);
  return {
    label: copyOf('firm.covering.row', { name: row.name, until }),
    spoken: copyOf('firm.covering.rowSpoken', { name: row.name, until }),
  };
}

function SidebarRow({
  row,
  current,
  onNavigate,
}: Readonly<{
  row: CoveringRow;
  current: boolean;
  onNavigate: (href: string) => void;
}>) {
  const colors = useColors();
  const { label, spoken } = useRowText(row);
  return (
    <Tap
      testID={`nav-covering-${row.membershipId}`}
      accessibilityRole="link"
      accessibilityLabel={spoken}
      {...selectedProps(current, false, 'link')}
      aria-current={current ? 'page' : undefined}
      onPress={() => {
        onNavigate(coveringHref(row.accountId));
      }}
      style={{
        paddingHorizontal: space.md,
        borderRadius: radius.input,
        backgroundColor: current ? colors.brandTint : 'transparent',
        justifyContent: 'center',
      }}
    >
      <Text variant="label" color={current ? colors.brand : colors.textSecondary}>
        {label}
      </Text>
    </Tap>
  );
}

/**
 * The "Covering" section of the firm sidebar (AF05, demo Firm Workspace V2): each colleague away today who named the
 * member as cover, until when, and a link to the work routed to the member. Nothing when there is nothing to cover.
 */
export function CoveringNav({
  rows,
  current,
  onNavigate,
}: Readonly<{
  rows: CoveringRow[];
  /** The account id of the covering page shown, if any. */
  current: string | null;
  onNavigate: (href: string) => void;
}>) {
  const colors = useColors();
  const copyOf = useCopy();
  if (rows.length === 0) return null;
  return (
    <View
      testID="nav-covering"
      accessibilityRole="list"
      accessibilityLabel={copyOf('firm.covering.heading')}
      style={{ gap: space.xs }}
    >
      <Text variant="caption" color={colors.textSecondary} aria-hidden>
        {copyOf('firm.covering.heading')}
      </Text>
      {rows.map((row) => (
        <View key={row.membershipId} accessibilityRole="listitem">
          <SidebarRow row={row} current={current === row.accountId} onNavigate={onNavigate} />
        </View>
      ))}
    </View>
  );
}

function CardRow({ row, onOpen }: Readonly<{ row: CoveringRow; onOpen: (href: string) => void }>) {
  const { label } = useRowText(row);
  return (
    <SecondaryButton
      testID={`more-covering-${row.membershipId}`}
      label={label}
      onPress={() => {
        onOpen(coveringHref(row.accountId));
      }}
    />
  );
}

/** The same "Covering" section on the phone's More tab; nothing when there is nothing to cover. */
export function CoveringCard({
  rows,
  onOpen,
}: Readonly<{
  rows: CoveringRow[];
  onOpen: (href: string) => void;
}>) {
  const copyOf = useCopy();
  if (rows.length === 0) return null;
  return (
    <Card>
      <View style={{ gap: space.sm }} testID="more-covering">
        <Text variant="answer" accessibilityRole="header" aria-level={2}>
          {copyOf('firm.covering.heading')}
        </Text>
        {rows.map((row) => (
          <CardRow key={row.membershipId} row={row} onOpen={onOpen} />
        ))}
      </View>
    </Card>
  );
}
