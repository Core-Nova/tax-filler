import type { ReactNode } from 'react';
import { ScrollView, View } from 'react-native';
import { Text } from '../../../../components/ui';
import { useColors } from '../../../../providers';
import { size, space, stroke } from '../../../../theme/tokens';
import { useIsPhone } from '../../components/AreaTabs';
import { Cell } from '../../accounting/components/TableParts';

export interface BookColumn {
  key: string;
  label: string;
  width: number;
  right?: boolean;
}

export interface BookRow {
  key: string;
  cells: Record<string, ReactNode>;
  strong?: boolean;
}

type TableProps = Readonly<{
  testID: string;
  label: string;
  columns: BookColumn[];
  rows: BookRow[];
}>;

function CellText({ row, children }: Readonly<{ row: BookRow; children: ReactNode }>) {
  const text = typeof children === 'string';
  return text ? (
    <Text variant={row.strong ? 'label' : 'caption'}>{children}</Text>
  ) : (
    <>{children}</>
  );
}

/** On a phone each row is a card of labelled values, so nothing scrolls sideways. */
function RowCards({ testID, label, columns, rows }: TableProps) {
  const colors = useColors();
  return (
    <View accessibilityRole="list" accessibilityLabel={label} testID={testID}>
      {rows.map((row) => (
        <View
          key={row.key}
          accessibilityRole="listitem"
          testID={`${testID}-${row.key}`}
          style={{
            gap: space.xs,
            paddingVertical: space.sm,
            borderBottomWidth: stroke.hairline,
            borderColor: colors.border,
          }}
        >
          {columns
            .filter((c) => row.cells[c.key] !== '' && row.cells[c.key] !== undefined)
            .map((c) => (
              <View key={c.key} style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
                <Text variant="caption" color={colors.textSecondary}>{`${c.label}: `}</Text>
                <CellText row={row}>{row.cells[c.key]}</CellText>
              </View>
            ))}
        </View>
      ))}
    </View>
  );
}

/** A table to read: with fixed columns on a wide screen (it scrolls inside its own frame), as cards on a phone. */
export function BookTable(props: TableProps) {
  const { testID, label, columns, rows } = props;
  const colors = useColors();
  const phone = useIsPhone();
  if (phone) return <RowCards {...props} />;
  const line = {
    flexDirection: 'row' as const,
    minHeight: size.touchTarget,
    borderBottomWidth: stroke.hairline,
    borderColor: colors.border,
  };
  return (
    <ScrollView horizontal tabIndex={0}>
      <View role="table" aria-label={label} testID={testID}>
        <View role="row" style={{ ...line, backgroundColor: colors.surfaceMuted }}>
          {columns.map((c) => (
            <Cell key={c.key} width={c.width} role="columnheader" right={c.right ?? false}>
              <Text
                variant="caption"
                color={colors.textSecondary}
                style={{ textAlign: c.right ? 'right' : 'left' }}
              >
                {c.label}
              </Text>
            </Cell>
          ))}
        </View>
        {rows.map((row) => (
          <View key={row.key} role="row" style={line} testID={`${testID}-${row.key}`}>
            {columns.map((c) => (
              <Cell key={c.key} width={c.width} right={c.right ?? false}>
                <CellText row={row}>{row.cells[c.key]}</CellText>
              </Cell>
            ))}
          </View>
        ))}
      </View>
    </ScrollView>
  );
}
