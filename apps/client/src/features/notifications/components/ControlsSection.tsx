import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { Text } from '../../../components/ui';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import { attempt } from '../../delegation/api/attempt';
import { ChipButton } from '../../firm/components/FirmParts';
import { shortId } from '../model/schedule';

export interface MuteView {
  kind: 'client' | 'thread';
  sourceId: string;
  until?: string | null | undefined;
}

export interface ControlsView {
  urgentOnly: boolean;
  mutes: MuteView[];
}

/** What the section needs: the account's and the firm member's API both have it. */
export interface ControlsApi {
  controls(): Promise<ControlsView>;
  setUrgentOnly(enabled: boolean): Promise<ControlsView>;
  unmute(kind: 'client' | 'thread', sourceId: string): Promise<void>;
}

type State =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'none' }
  | { status: 'ready'; controls: ControlsView };

const day = (iso: string) => iso.slice(0, 10);

/**
 * "Urgent only" and the mutes of the person in their active firm (AF20). A person with no firm has none (404): the
 * section is left out. A mute shows its kind and the start of its id, never a name; it is made from the client or the
 * conversation itself and ended here.
 */
export function ControlsSection({ api }: { api: ControlsApi }) {
  const { t } = useI18n();
  const colors = useColors();
  const [state, setState] = useState<State>({ status: 'loading' });
  const [failed, setFailed] = useState(false);

  const load = useCallback(() => {
    void attempt(() => api.controls()).then((r) =>
      setState(
        r.ok
          ? { status: 'ready', controls: r.value }
          : r.code === 'not_found'
            ? { status: 'none' }
            : { status: 'error' },
      ),
    );
  }, [api]);
  useEffect(load, [load]);

  const change = useCallback(async (call: () => Promise<unknown>) => {
    setFailed(false);
    const r = await attempt(call);
    if (!r.ok) setFailed(true);
    return r.ok;
  }, []);

  if (state.status === 'none') return null;
  return (
    <View style={{ gap: space.sm }} testID="notif-controls">
      <Text variant="answer" accessibilityRole="header">
        {t('notif.controls.title')}
      </Text>
      <Text variant="caption" color={colors.textSecondary}>
        {t('notif.controls.intro')}
      </Text>
      {state.status === 'loading' ? (
        <ActivityIndicator color={colors.brand} accessibilityLabel={t('common.loading')} />
      ) : null}
      {state.status === 'error' ? (
        <View style={{ gap: space.sm }}>
          <Text color={colors.error} accessibilityRole="alert" testID="notif-controls-error">
            {t('notif.controls.loadFailed')}
          </Text>
          <ChipButton testID="notif-controls-retry" label={t('save.retry')} onPress={load} />
        </View>
      ) : null}
      {state.status === 'ready' ? (
        <>
          <ChipButton
            testID="notif-urgent-only"
            label={t(state.controls.urgentOnly ? 'notif.urgent.on' : 'notif.urgent.off')}
            selected={state.controls.urgentOnly}
            onPress={() =>
              void change(async () => {
                const next = await api.setUrgentOnly(!state.controls.urgentOnly);
                setState({ status: 'ready', controls: next });
              })
            }
          />
          <Text variant="caption" color={colors.textSecondary}>
            {t('notif.urgent.note')}
          </Text>
          <Text variant="label" accessibilityRole="header">
            {t('notif.mutes.title')}
          </Text>
          {state.controls.mutes.length === 0 ? (
            <Text color={colors.textSecondary} testID="notif-mutes-empty">
              {t('notif.mutes.none')}
            </Text>
          ) : null}
          {state.controls.mutes.map((m) => {
            const name = `${t(m.kind === 'client' ? 'notif.mutes.client' : 'notif.mutes.thread')} ${shortId(m.sourceId)}`;
            const until = m.until
              ? `${t('notif.mutes.until')} ${day(m.until)}`
              : t('notif.mutes.always');
            return (
              <View
                key={`${m.kind}-${m.sourceId}`}
                style={{ gap: space.xs }}
                testID={`notif-mute-${m.sourceId}`}
              >
                <Text>{`${name}, ${until}`}</Text>
                <ChipButton
                  testID={`notif-unmute-${m.sourceId}`}
                  label={t('notif.mutes.end')}
                  accessibilityLabel={`${t('notif.mutes.end')}: ${name}`}
                  onPress={() =>
                    void change(async () => {
                      await api.unmute(m.kind, m.sourceId);
                      load();
                    })
                  }
                />
              </View>
            );
          })}
          {failed ? (
            <Text color={colors.error} accessibilityRole="alert" testID="notif-controls-save-error">
              {t('notif.saveFailed')}
            </Text>
          ) : null}
        </>
      ) : null}
    </View>
  );
}
