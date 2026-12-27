import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { PrimaryButton, Text } from '../../../components/ui';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import { useFirm } from '../hooks/FirmProvider';
import { useCopy } from '../../../i18n/useCopy';
import { useLoad } from '../../../api/query/useLoad';
import { type CallNotice, useCalls } from '../hooks/useRecordCalls';
import { CHANNELS, type Edits, defaultsChange, defaultsRows, editKey } from '../model/settings';
import { CallNoticeLine, Section } from './FileParts';
import { ChipButton } from './FirmParts';

const keyOf = (p: { status: number }): CallNotice => ({
  key:
    p.status === 403
      ? 'firm.notif.defaultsForbidden'
      : p.status === 400
        ? 'firm.notif.refused'
        : 'firm.guard.failed',
  reload: false,
});

/**
 * The firm's defaults for the notification grid (AF20): what members get who have not chosen for themselves. Reading
 * needs `firm.read`; saving needs `firm.manage` and a member without it sees the refusal. A default never changes a
 * member's own choice.
 */
export function FirmDefaults() {
  const copyOf = useCopy();
  const colors = useColors();
  const { api } = useFirm();
  const { lang } = useI18n();
  const defaults = useLoad(() => api.firmDefaults(), lang);
  const [edits, setEdits] = useState<Edits>({});
  const calls = useCalls(() => {
    setEdits({});
    defaults.reload();
  }, keyOf);
  const data = defaults.state.status === 'ready' ? defaults.state.data : null;
  const save = useCallback(() => {
    if (!data) return;
    const settings = defaultsChange(data, edits);
    if (settings.length > 0) void calls.run(() => api.updateFirmDefaults({ settings }));
  }, [api, calls, data, edits]);
  return (
    <Section
      id="notif-defaults"
      title={copyOf('firm.notif.defaults')}
      note={copyOf('firm.notif.defaultsNote')}
      failed={defaults.state.status === 'error'}
      onRetry={defaults.reload}
    >
      {data ? (
        <>
          <View style={{ gap: space.md }} testID="defaults-grid" accessibilityRole="list">
            {defaultsRows(data, edits)
              .filter((row) => !row.locked)
              .map((row) => (
                <View key={row.eventKey} role="listitem">
                  <View
                    style={{ gap: space.xs }}
                    testID={`default-${row.eventKey}`}
                    accessibilityRole="group"
                    accessibilityLabel={row.label}
                  >
                    <Text variant="answer">{row.label}</Text>
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
                      {CHANNELS.map((channel) => {
                        const cell = row.cells[channel];
                        if (!cell) return null;
                        const state = copyOf(cell.enabled ? 'firm.notif.on' : 'firm.notif.off');
                        const name = copyOf(`firm.notif.channel.${channel}`);
                        return (
                          <ChipButton
                            key={channel}
                            testID={`default-${row.eventKey}-${channel}`}
                            label={`${name}: ${state}${cell.overridden ? ' *' : ''}`}
                            accessibilityLabel={`${row.label}, ${name}: ${state}${cell.overridden ? `, ${copyOf('firm.notif.defaultChanged')}` : ''}`}
                            selected={cell.enabled}
                            onPress={() =>
                              setEdits((e) => ({
                                ...e,
                                [editKey(row.eventKey, channel)]: !cell.enabled,
                              }))
                            }
                          />
                        );
                      })}
                    </View>
                  </View>
                </View>
              ))}
          </View>
          <Text variant="caption" color={colors.textSecondary}>
            {copyOf('firm.notif.defaultsLegend')}
          </Text>
          <PrimaryButton
            testID="defaults-save"
            label={copyOf('firm.notif.defaultsSave')}
            loading={calls.busy}
            onPress={save}
          />
          <CallNoticeLine notice={calls.notice} testID="defaults-notice" />
        </>
      ) : null}
    </Section>
  );
}
