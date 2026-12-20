import { useState } from 'react';
import { View } from 'react-native';
import { Card, Field, Text } from '../../../components/ui';
import { useColors } from '../../../providers';
import { space } from '../../../theme/tokens';
import { useFirm } from '../hooks/FirmProvider';
import { can } from '../model/more';
import { useCopy } from '../../../i18n/useCopy';
import { useInboxSettings } from '../hooks/useInboxTools';
import { ChipButton } from './FirmParts';

/**
 * The firm's first-reply time (AF37, on the Settings tab for inboxes): how many hours a new item may wait for a first answer before the inbox calls it
 * overdue. Everyone sees it; a member who manages the firm changes it. Nothing shows while the inbox tools are off.
 */
export function FirstReplySetting({ settings }: { settings: ReturnType<typeof useInboxSettings> }) {
  const copyOf = useCopy();
  const colors = useColors();
  const { me } = useFirm();
  const [hours, setHours] = useState('');
  if (!settings.tools) return null;
  const parsed = Number(hours);
  const valid = Number.isInteger(parsed) && parsed >= 1 && parsed <= 720;
  const current = settings.firstReplyHours;
  return (
    <View style={{ gap: space.sm }} testID="first-reply-setting">
      <Text color={colors.textSecondary}>
        {current === null
          ? copyOf('firm.inbox.sla.none')
          : copyOf('firm.inbox.sla.current', { hours: String(current) })}
      </Text>
      {can(me, 'firm.manage') ? (
        <View style={{ gap: space.sm }}>
          <Field
            testID="sla-hours"
            label={copyOf('firm.inbox.sla.label')}
            hint={copyOf('firm.inbox.sla.hint')}
            value={hours}
            onChangeText={setHours}
            keyboardType="number-pad"
            maxLength={3}
          />
          <View style={{ flexDirection: 'row', gap: space.sm }}>
            <ChipButton
              testID="sla-save"
              label={copyOf('firm.inbox.sla.save')}
              disabled={settings.saving || !valid}
              onPress={() => settings.save(parsed)}
            />
            <ChipButton
              testID="sla-clear"
              label={copyOf('firm.inbox.sla.clear')}
              disabled={settings.saving || current === null}
              onPress={() => settings.save(null)}
            />
          </View>
          {settings.saveFailed ? (
            <Text color={colors.error} accessibilityRole="alert" testID="sla-failed">
              {copyOf('firm.inbox.sla.failed')}
            </Text>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

/** The first-reply time as a card of the firm settings: the same setting and call as before, off while the tools are off. */
export function FirstReplyCard() {
  const copyOf = useCopy();
  const settings = useInboxSettings();
  if (!settings.tools) return null;
  return (
    <Card>
      <View style={{ gap: space.sm }} testID="settings-first-reply">
        <Text variant="answer" accessibilityRole="header" aria-level={2}>
          {copyOf('firm.inbox.sla.title')}
        </Text>
        <FirstReplySetting settings={settings} />
      </View>
    </Card>
  );
}
