import type { AccessLogEntry } from '@taxfiller/api-types';
import { useCallback, useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { Text } from '../../../components/ui';
import { useColors } from '../../../providers';
import { space } from '../../../theme/tokens';
import { ApiError } from '../../../api/client';
import { useFirm } from '../hooks/FirmProvider';
import { useCopy } from '../hooks/useCopy';
import { useDirectory } from '../hooks/useDirectory';
import { accessRows, momentText } from '../model/settings';
import { Section } from './FileParts';
import { ChipButton, FirmFrame } from './FirmParts';

type State =
  | { status: 'loading' }
  | { status: 'forbidden' }
  | { status: 'error' }
  | { status: 'ready'; items: AccessLogEntry[]; next: string | null };

/** Who reached the firm's records (partners): newest first, codes and ids only; a member's id is shown as their name. */
export function AccessLogScreen() {
  const copyOf = useCopy();
  const colors = useColors();
  const { api } = useFirm();
  const directory = useDirectory();
  const [state, setState] = useState<State>({ status: 'loading' });
  const [busy, setBusy] = useState(false);

  const read = useCallback(
    async (cursor: string | null, keep: AccessLogEntry[]) => {
      setBusy(true);
      try {
        const page = await api.accessLog(cursor);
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
    [api],
  );
  useEffect(() => {
    void read(null, []);
  }, [read]);

  const rows = state.status === 'ready' ? accessRows(state.items) : [];
  return (
    <FirmFrame title={copyOf('firm.log.title')}>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ gap: space.md, paddingBottom: space.xl }}
      >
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
          {state.status === 'ready' && rows.length === 0 ? (
            <Text testID="log-empty" color={colors.textSecondary}>
              {copyOf('firm.log.empty')}
            </Text>
          ) : null}
          {rows.map((row) => (
            <View key={row.id} testID={`log-${row.id}`} style={{ gap: space.xs }}>
              <Text variant="answer">
                {`${copyOf(`firm.log.who.${row.who}`)}${row.who === 'member' ? ` · ${directory.memberName(row.actorId)}` : ''}`}
              </Text>
              <Text variant="caption" color={colors.textSecondary}>
                {`${momentText(row.time)} · ${row.service} · ${row.permission} · ${row.resourceType}`}
              </Text>
              <Text variant="caption" color={row.allowed ? colors.textSecondary : colors.error}>
                {copyOf(row.allowed ? 'firm.log.allowed' : 'firm.log.denied')}
              </Text>
            </View>
          ))}
          {state.status === 'ready' && state.next ? (
            <ChipButton
              testID="log-more"
              label={copyOf('firm.log.more')}
              disabled={busy}
              onPress={() => void read(state.next, state.items)}
            />
          ) : null}
        </Section>
      </ScrollView>
    </FirmFrame>
  );
}
