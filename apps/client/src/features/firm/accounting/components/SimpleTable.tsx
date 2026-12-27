import { type ReactNode, useCallback, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { Tap, Text } from '../../../../components/ui';
import { useCopy } from '../../../../i18n/useCopy';
import { useColors } from '../../../../providers';
import { size, stroke } from '../../../../theme/tokens';
import { ChipButton } from '../../components/FirmParts';
import { Cell } from './TableParts';

export interface TableColumn {
  key: string;
  label: string;
  width: number;
  right?: boolean;
}

export interface TableRow {
  key: string;
  cells: Record<string, ReactNode>;
  /** The whole row for a screen reader, when it opens something. */
  label?: string;
  onPress?: () => void;
  strong?: boolean;
}

function RowText({
  row,
  first,
  children,
}: Readonly<{ row: TableRow; first: boolean; children: string }>) {
  const colors = useColors();
  return (
    <Text
      variant={row.strong ? 'label' : 'caption'}
      {...(row.onPress && first ? { color: colors.brand } : {})}
    >
      {children}
    </Text>
  );
}

function RowCells({ columns, row }: Readonly<{ columns: TableColumn[]; row: TableRow }>) {
  return columns.map((c) => {
    const content = row.cells[c.key];
    return (
      <Cell key={c.key} width={c.width} right={c.right ?? false}>
        {typeof content === 'string' ? (
          <RowText row={row} first={c === columns[0]}>
            {content}
          </RowText>
        ) : (
          content
        )}
      </Cell>
    );
  });
}

/** A table of a desktop page to read; wider than its place, it scrolls inside its own frame. A phone shows cards instead. */
export function SimpleTable({
  testID,
  label,
  columns,
  rows,
}: Readonly<{ testID: string; label: string; columns: TableColumn[]; rows: TableRow[] }>) {
  const colors = useColors();
  const line = {
    flexDirection: 'row' as const,
    minHeight: size.touchTarget,
    borderBottomWidth: stroke.hairline,
    borderColor: colors.border,
  };
  return (
    <ScrollView horizontal>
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
          <View key={row.key} role="row" style={line}>
            <RowCells columns={columns} row={row} />
            {row.onPress ? (
              <Tap
                testID={`${testID}-${row.key}`}
                accessibilityRole="button"
                accessibilityLabel={row.label ?? row.key}
                onPress={row.onPress}
                style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 }}
              />
            ) : null}
          </View>
        ))}
      </View>
    </ScrollView>
  );
}

const STEP = 50;

/** The first rows of a long list, and a button for the next ones, so a big employer does not draw everything at once. */
export function useShown<T>(items: T[], testID: string): { shown: T[]; more: ReactNode } {
  const copyOf = useCopy();
  const [count, setCount] = useState(STEP);
  const next = useCallback(() => {
    setCount((now) => now + STEP);
  }, []);
  const more =
    items.length > count ? (
      <ChipButton testID={testID} label={copyOf('firm.vat.more')} onPress={next} />
    ) : null;
  return { shown: items.slice(0, count), more };
}
