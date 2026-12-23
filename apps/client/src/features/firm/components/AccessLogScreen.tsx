import type { AccessLogEntry, AccessLogPage } from '@taxfiller/api-types';
import type { FirmApi } from '../api/firmApi';
import { useCallback, useEffect, useState } from 'react';
import { FlatList, View } from 'react-native';
import { Field, Text } from '../../../components/ui';
import { useColors } from '../../../providers';
import { space } from '../../../theme/tokens';
import { ApiError } from '../../../api/client';
import { useFirm } from '../hooks/FirmProvider';
import { useCopy } from '../../../i18n/useCopy';
import { useDirectory } from '../hooks/useDirectory';
import {
  type AccessFilter,
  type AccessLogFilters,
  NO_ACCESS_FILTER,
  actionsIn,
  filterAccessRows,
  isFiltered,
  memberIdsIn,
  serverFilters,
} from '../model/accessFilter';
import { type AccessRow, accessRows, momentText } from '../model/settings';
import { Section } from './FileParts';
import { ChipButton, FirmFrame } from './FirmParts';

type State =
  | { status: 'loading' }
  | { status: 'forbidden' }
  | { status: 'error' }
  | { status: 'ready'; items: AccessLogEntry[]; next: string | null };

type Copy = ReturnType<typeof useCopy>;

function ChipRow({
  label,
  id,
  value,
  options,
  onPick,
}: {
  label: string;
  id: string;
  value: string;
  options: { value: string; label: string }[];
  onPick: (value: string) => void;
}) {
  return (
    <View style={{ gap: space.xs }} accessibilityRole="radiogroup" accessibilityLabel={label}>
      <Text variant="label">{label}</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xs }}>
        {options.map((o) => (
          <ChipButton
            key={o.value || 'any'}
            testID={`log-${id}-${o.value || 'any'}`}
            label={o.label}
            selected={value === o.value}
            onPress={() => onPick(o.value)}
          />
        ))}
      </View>
    </View>
  );
}

/** One page: with the service's filters (AF04) when any is set, else as before (with the client group when given). */
function readPage(
  api: FirmApi,
  cursor: string | null,
  clientId: string | undefined,
  narrowed: AccessLogFilters | null,
): Promise<AccessLogPage> {
  if (narrowed) return api.accessLog(cursor, clientId, narrowed);
  return clientId ? api.accessLog(cursor, clientId) : api.accessLog(cursor);
}

/** The colleagues and actions seen in any page loaded so far, so a filter keeps its other choices. */
interface Seen {
  members: string[];
  actions: string[];
}

const NOTHING_SEEN: Seen = { members: [], actions: [] };

function withSeen(seen: Seen, rows: AccessRow[]): Seen {
  return {
    members: [...new Set([...seen.members, ...memberIdsIn(rows)])],
    actions: [...new Set([...seen.actions, ...actionsIn(rows)])].sort((a, b) => a.localeCompare(b)),
  };
}

/** Member, action, result and date range (AF04): the service applies them to the whole log. */
function Filters({
  seen,
  filter,
  onChange,
  memberName,
  copyOf,
}: {
  seen: Seen;
  filter: AccessFilter;
  onChange: (next: AccessFilter) => void;
  memberName: (id: string) => string;
  copyOf: Copy;
}) {
  const any = { value: '', label: copyOf('firm.log.filter.any') };
  return (
    <View testID="log-filters" style={{ gap: space.sm }}>
      <ChipRow
        label={copyOf('firm.log.filter.member')}
        id="member"
        value={filter.member}
        options={[any, ...seen.members.map((id) => ({ value: id, label: memberName(id) }))]}
        onPick={(member) => onChange({ ...filter, member })}
      />
      <ChipRow
        label={copyOf('firm.log.filter.action')}
        id="action"
        value={filter.action}
        options={[any, ...seen.actions.map((a) => ({ value: a, label: actionLabel(copyOf, a) }))]}
        onPick={(action) => onChange({ ...filter, action })}
      />
      <ChipRow
        label={copyOf('firm.log.filter.result')}
        id="result"
        value={filter.result}
        options={[
          any,
          { value: 'allowed', label: copyOf('firm.log.allowed') },
          { value: 'denied', label: copyOf('firm.log.denied') },
        ]}
        onPick={(result) => onChange({ ...filter, result: result as AccessFilter['result'] })}
      />
      <Field
        testID="log-from"
        label={copyOf('firm.log.filter.from')}
        value={filter.from}
        onChangeText={(from) => onChange({ ...filter, from: from.trim() })}
        maxLength={10}
        autoCapitalize="none"
      />
      <Field
        testID="log-to"
        label={copyOf('firm.log.filter.to')}
        value={filter.to}
        onChangeText={(to) => onChange({ ...filter, to: to.trim() })}
        maxLength={10}
        autoCapitalize="none"
      />
      <Text variant="caption">{copyOf('firm.log.filter.noGroup')}</Text>
      {isFiltered(filter) ? (
        <ChipButton
          testID="log-clear"
          label={copyOf('firm.log.filter.clear')}
          onPress={() => onChange(NO_ACCESS_FILTER)}
        />
      ) : null}
    </View>
  );
}

/** The client filter (AF28): read by the service, so it reaches back past the loaded entries. */
function ClientFilter({
  clientId,
  clientName,
  onClear,
  copyOf,
}: {
  clientId: string | undefined;
  clientName: (id: string) => string;
  onClear: () => void;
  copyOf: Copy;
}) {
  if (!clientId) return null;
  return (
    <View testID="log-client" style={{ gap: space.xs }}>
      <Text variant="label">
        {copyOf('firm.log.client.only', { client: clientName(clientId) })}
      </Text>
      <ChipButton testID="log-client-all" label={copyOf('firm.log.client.all')} onPress={onClear} />
    </View>
  );
}

/** The action as words ("Viewing a case"); a permission without copy shows its key. */
function actionLabel(copyOf: Copy, permission: string): string {
  return copyOf(`firm.log.action.${permission}`);
}

/** One entry: who, when, what, the result, and "Only this client" when it names one (AF28). */
function LogRow({
  row,
  filtered,
  onPickClient,
  copyOf,
}: {
  row: AccessRow;
  filtered: boolean;
  onPickClient: (clientId: string) => void;
  copyOf: Copy;
}) {
  const colors = useColors();
  const directory = useDirectory();
  return (
    <View testID={`log-${row.id}`} accessibilityRole="listitem" style={{ gap: space.xs }}>
      <Text variant="answer">
        {`${copyOf(`firm.log.who.${row.who}`)}${row.who === 'member' ? ` · ${directory.memberName(row.actorId)}` : ''}`}
      </Text>
      <Text variant="caption" color={colors.textSecondary}>
        {`${momentText(row.time)} · ${actionLabel(copyOf, row.permission)} · ${row.permission} · ${row.service} · ${row.resourceType}`}
      </Text>
      {/* a11y-ok: the words allowed or denied carry the meaning, colour is extra */}
      <Text variant="caption" color={row.allowed ? colors.textSecondary : colors.error}>
        {copyOf(row.allowed ? 'firm.log.allowed' : 'firm.log.denied')}
      </Text>
      {row.clientId && !filtered ? (
        <ChipButton
          testID={`log-client-pick-${row.id}`}
          label={`${copyOf('firm.log.client.pick')} · ${directory.clientName(row.clientId)}`}
          onPress={() => onPickClient(row.clientId as string)}
        />
      ) : null}
    </View>
  );
}

/**
 * Who reached the firm's records (partners): newest first; a member's id is shown as their name and the permission as
 * words. Filters (member, action, result, dates; AF04) and the client filter (AF28, "who opened which client", from the
 * route `?client=` or an entry's "Only this client") are applied by the service, so they reach the whole log.
 */
/** The filters, the count of what is shown, and the two empty cases. */
function LogSummary({
  ready,
  all,
  seen,
  shown,
  filter,
  onFilter,
  memberName,
  copyOf,
}: {
  ready: boolean;
  all: AccessRow[];
  seen: Seen;
  shown: number;
  filter: AccessFilter;
  onFilter: (next: AccessFilter) => void;
  memberName: (id: string) => string;
  copyOf: Copy;
}) {
  const colors = useColors();
  if (!ready) return null;
  if (all.length === 0 && !isFiltered(filter)) {
    return (
      <Text testID="log-empty" color={colors.textSecondary}>
        {copyOf('firm.log.empty')}
      </Text>
    );
  }
  return (
    <>
      <Filters
        seen={seen}
        filter={filter}
        onChange={onFilter}
        memberName={memberName}
        copyOf={copyOf}
      />
      <Text variant="caption" testID="log-shown">
        {copyOf('firm.log.shown', { n: String(shown), total: String(all.length) })}
      </Text>
      <Text variant="caption">{copyOf('firm.log.filter.scope')}</Text>
      {shown === 0 ? (
        <Text testID="log-no-match" color={colors.textSecondary}>
          {copyOf('firm.log.filter.none')}
        </Text>
      ) : null}
    </>
  );
}

/** A page of the log is 50 rows at most: all of it is drawn at start, a longer list is windowed. */
const ROWS_AT_START = 50;

export function AccessLogScreen({
  clientId: initialClient,
}: { clientId?: string | undefined } = {}) {
  const copyOf = useCopy();
  const colors = useColors();
  const { api } = useFirm();
  const directory = useDirectory();
  const [state, setState] = useState<State>({ status: 'loading' });
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState<AccessFilter>(NO_ACCESS_FILTER);
  const [clientId, setClientId] = useState<string | undefined>(initialClient);
  const [seen, setSeen] = useState<Seen>(NOTHING_SEEN);
  // AF04: a change of a filter the service applies reads the log again (a half-typed date changes nothing)
  const serverKey = JSON.stringify(serverFilters(filter) ?? null);

  const read = useCallback(
    async (cursor: string | null, keep: AccessLogEntry[]) => {
      setBusy(true);
      try {
        const narrowed = JSON.parse(serverKey) as AccessLogFilters | null;
        const page = await readPage(api, cursor, clientId, narrowed);
        setSeen((before) => withSeen(before, accessRows(page.items)));
        setState({ status: 'ready', items: [...keep, ...page.items], next: page.nextCursor });
      } catch (e) {
        setState(
          e instanceof ApiError && (e.status === 403 || e.status === 404)
            ? { status: 'forbidden' }
            : { status: 'error' },
        );
      } finally {
        setBusy(false);
      }
    },
    [api, clientId, serverKey],
  );
  useEffect(() => {
    // a filter change keeps the list on screen (narrowed here at once) until the service's answer replaces it
    setState((before) => (before.status === 'ready' ? before : { status: 'loading' }));
    void read(null, []);
  }, [read]);

  const all = state.status === 'ready' ? accessRows(state.items) : [];
  const rows = filterAccessRows(all, filter);
  return (
    <FirmFrame title={copyOf('firm.log.title')}>
      <FlatList
        testID="log-list"
        accessibilityRole="list"
        style={{ flex: 1 }}
        contentContainerStyle={{ gap: space.md, paddingBottom: space.xl }}
        data={rows}
        keyExtractor={(row) => row.id}
        initialNumToRender={ROWS_AT_START}
        maxToRenderPerBatch={ROWS_AT_START}
        windowSize={7}
        ListHeaderComponent={
          <>
            <Section
              id="access-log"
              title={copyOf('firm.log.entries')}
              note={copyOf('firm.log.note')}
              failed={state.status === 'error'}
              onRetry={() => void read(null, [])}
            >
              {state.status === 'forbidden' ? (
                <Text testID="log-forbidden" color={colors.warning}>
                  {copyOf('firm.log.partnerOnly')}
                </Text>
              ) : null}
              <ClientFilter
                clientId={clientId}
                clientName={directory.clientName}
                onClear={() => setClientId(undefined)}
                copyOf={copyOf}
              />
              <LogSummary
                ready={state.status === 'ready'}
                all={all}
                seen={seen}
                shown={rows.length}
                filter={filter}
                onFilter={setFilter}
                memberName={directory.memberName}
                copyOf={copyOf}
              />
            </Section>
          </>
        }
        renderItem={({ item }) => (
          <LogRow
            row={item}
            filtered={Boolean(clientId)}
            onPickClient={setClientId}
            copyOf={copyOf}
          />
        )}
        ListFooterComponent={
          <>
            {state.status === 'ready' && state.next ? (
              <ChipButton
                testID="log-more"
                label={copyOf('firm.log.more')}
                disabled={busy}
                onPress={() => void read(state.next, state.items)}
              />
            ) : null}
          </>
        }
      />
    </FirmFrame>
  );
}
