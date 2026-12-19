import type { RecordEnvelope, RecordType } from '@taxfiller/api-types';
import type { ReactNode } from 'react';
import { View } from 'react-native';
import { Text } from '../../../components/ui';
import { useColors } from '../../../providers';
import { space } from '../../../theme/tokens';
import { useLiveRefresh } from '../hooks/FirmLive';
import { useCopy } from '../../../i18n/useCopy';
import {
  type CallNotice,
  itemsOfLoad,
  useCalls,
  useRecordWrites,
  useRecords,
} from '../hooks/useRecordCalls';
import type { ListParams } from '../api/firmApi';
import { eventTypeOf } from '../model/live';
import { titleOf } from '../model/rows';
import { CallNoticeLine, MoveButtons, Section } from './FileParts';
import { ChipButton } from './FirmParts';
import { writeProblem } from './EngagementsScreen';

/** What one row shows: a title, grey lines under it and an optional warning line. */
export interface RowInfo {
  title: string;
  lines: string[];
  warn?: string | undefined;
  /** `error` colours the warning red, otherwise it is amber. */
  severe?: boolean;
}

export type ListContext = {
  busy: boolean;
  reload: () => void;
  calls: ReturnType<typeof useCalls>;
  writes: ReturnType<typeof useRecordWrites>;
  items: RecordEnvelope[];
};

/** The default description of a row: the record's title and its status. */
export const plainRow = (r: RecordEnvelope): RowInfo => ({
  title: titleOf(r),
  lines: [r.status.label ?? r.status.key],
});

/**
 * One list of firm records in a card: a row each (title, lines, the server's moves, a way to open the record in the
 * record panel), then the form of the screen. Writes run one at a time and show the refused call's line; the list is
 * read again after each accepted write and when the stream says the type changed.
 */
export function RecordList({
  id,
  title,
  note,
  type,
  params = { limit: 100 },
  paramsKey = '',
  describe = plainRow,
  onOpen,
  keyOf = writeProblem,
  empty,
  head,
  rowExtra,
  form,
  hideMoves,
  arrange,
}: {
  id: string;
  title: string;
  note?: string | undefined;
  type: RecordType;
  params?: ListParams;
  paramsKey?: string;
  describe?: (record: RecordEnvelope) => RowInfo;
  onOpen?: ((type: string, id: string) => void) | undefined;
  keyOf?: (p: { status: number; code?: string | undefined }) => CallNotice;
  empty?: string | undefined;
  /** Controls above the rows (filters); a function gets every record read, before `arrange` (for counts and totals). */
  head?: ReactNode | ((all: RecordEnvelope[]) => ReactNode);
  /** Extra buttons under a row, after the moves. */
  rowExtra?: ((record: RecordEnvelope, ctx: ListContext) => ReactNode) | undefined;
  /** The add form under the rows. */
  form?: ((ctx: ListContext) => ReactNode) | undefined;
  /** Moves hidden because the screen has its own button for them. */
  hideMoves?: string[] | undefined;
  /** Filters and orders the rows read (the list endpoints have no filter for it). */
  arrange?: ((items: RecordEnvelope[]) => RecordEnvelope[]) | undefined;
}) {
  const copyOf = useCopy();
  const colors = useColors();
  const list = useRecords(type, params, paramsKey);
  useLiveRefresh(list.reload, [eventTypeOf(type) ?? type]);
  const calls = useCalls(list.reload, keyOf);
  const writes = useRecordWrites(type, calls);
  const read = itemsOfLoad(list.state);
  const items = arrange ? arrange(read) : read;
  const ctx: ListContext = { busy: calls.busy, reload: list.reload, calls, writes, items };
  return (
    <Section
      id={id}
      title={title}
      note={note}
      failed={list.state.status === 'error'}
      onRetry={list.reload}
    >
      {typeof head === 'function' ? head(read) : head}
      {list.state.status === 'ready' && items.length === 0 ? (
        <Text color={colors.textSecondary} testID={`${id}-empty`}>
          {empty ?? copyOf('firm.rec.empty')}
        </Text>
      ) : null}
      {items.map((record) => (
        <RecordRow
          key={record.id}
          id={id}
          record={record}
          info={describe(record)}
          ctx={ctx}
          onOpen={onOpen ? () => onOpen(type, record.id) : undefined}
          extra={rowExtra?.(record, ctx)}
          hideMoves={hideMoves}
        />
      ))}
      {form?.(ctx)}
      <CallNoticeLine notice={calls.notice} onReload={list.reload} testID={`${id}-notice`} />
    </Section>
  );
}

function RecordRow({
  id,
  record,
  info,
  ctx,
  onOpen,
  extra,
  hideMoves,
}: {
  id: string;
  record: RecordEnvelope;
  info: RowInfo;
  ctx: ListContext;
  onOpen: (() => void) | undefined;
  extra: ReactNode;
  hideMoves: string[] | undefined;
}) {
  const copyOf = useCopy();
  const colors = useColors();
  const visible: RecordEnvelope = hideMoves
    ? { ...record, actions: record.actions.filter((a) => !hideMoves.includes(a.key)) }
    : record;
  return (
    <View testID={`${id}-${record.id}`} style={{ gap: space.xs }}>
      <Text variant="answer">{info.title}</Text>
      {info.lines.filter(Boolean).map((line, i) => (
        <Text key={i} variant="caption" color={colors.textSecondary}>
          {line}
        </Text>
      ))}
      {info.warn ? (
        // a11y-ok: the warning text carries the meaning, colour is extra
        <Text
          variant="caption"
          color={info.severe ? colors.error : colors.warning}
          testID={`${id}-warn-${record.id}`}
        >
          {info.warn}
        </Text>
      ) : null}
      <MoveButtons
        record={visible}
        busy={ctx.busy}
        label={(a) => a.label ?? a.key}
        onMove={(r, a, input) => void ctx.writes.move(r, a, input)}
      />
      {extra}
      {onOpen ? (
        <ChipButton
          testID={`${id}-open-${record.id}`}
          label={copyOf('firm.open')}
          onPress={onOpen}
        />
      ) : null}
    </View>
  );
}
