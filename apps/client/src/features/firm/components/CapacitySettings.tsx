import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { DangerAction } from '../../../components/ConfirmDialog';
import { Card, Field, PrimaryButton, Text } from '../../../components/ui';
import { Announcement } from '../../../components/announcer';
import { useColors } from '../../../providers';
import { space } from '../../../theme/tokens';
import { useCapacitySettings } from '../hooks/useCapacitySettings';
import { useCopy } from '../../../i18n/useCopy';
import type { MemberName } from '../model/jobReview';
import { parseWeeklyHours } from '../model/reports';

function HoursRow({
  testID,
  label,
  shown,
  removable,
  onSave,
}: {
  testID: string;
  label: string;
  shown: string;
  removable: boolean;
  onSave: (hours: number | null) => Promise<boolean>;
}) {
  const copyOf = useCopy();
  const colors = useColors();
  const [text, setText] = useState(shown);
  const [note, setNote] = useState<'saved' | 'invalid' | 'failed' | null>(null);
  const submit = useCallback(async () => {
    const hours = parseWeeklyHours(text);
    if (hours === null) return setNote('invalid');
    setNote((await onSave(hours)) ? 'saved' : 'failed');
  }, [text, onSave]);
  const remove = useCallback(
    async () => setNote((await onSave(null)) ? 'saved' : 'failed'),
    [onSave],
  );
  return (
    <View style={{ gap: space.sm }}>
      <Field
        testID={`${testID}-hours`}
        label={label}
        value={text}
        keyboardType="decimal-pad"
        onChangeText={setText}
        {...(note === 'invalid' ? { error: copyOf('firm.capacity.invalid') } : {})}
      />
      <PrimaryButton
        testID={`${testID}-save`}
        label={copyOf('firm.capacity.save')}
        onPress={submit}
      />
      {removable ? (
        <DangerAction
          testID={`${testID}-remove`}
          label={copyOf('firm.capacity.remove')}
          onConfirm={remove}
        />
      ) : null}
      {note === 'saved' ? (
        <>
          <Text color={colors.textSecondary}>{copyOf('firm.capacity.saved')}</Text>
          <Announcement message={copyOf('firm.capacity.saved')} />
        </>
      ) : null}
      {note === 'failed' ? (
        <Text color={colors.error} accessibilityRole="alert">
          {copyOf('firm.reports.exportFailed')}
        </Text>
      ) : null}
    </View>
  );
}

/**
 * The firm's weekly hours and each member's own (AF36), for a person who manages the firm. Hidden while the flag is
 * off for the firm. A day of the planner's capacity is a fifth of these hours, less absences.
 */
export function CapacitySettings({ people }: { people: MemberName[] }) {
  const copyOf = useCopy();
  const { state, save } = useCapacitySettings();
  if (state.status !== 'ready') return null;
  const own = new Map(state.settings.members.map((m) => [m.memberId, m.weeklyHours]));
  return (
    <Card>
      <View style={{ gap: space.md }} testID="capacity-settings">
        <Text variant="title" accessibilityRole="header" aria-level={2}>
          {copyOf('firm.capacity.title')}
        </Text>
        <HoursRow
          testID="capacity-default"
          label={copyOf('firm.capacity.default')}
          shown={state.settings.defaultWeeklyHours}
          removable={false}
          onSave={(hours) => save(null, hours)}
        />
        {people.map((person) => (
          <HoursRow
            key={`${person.id}-${own.get(person.id) ?? state.settings.defaultWeeklyHours}`}
            testID={`capacity-${person.id}`}
            label={copyOf('firm.capacity.member', { name: person.name })}
            shown={own.get(person.id) ?? state.settings.defaultWeeklyHours}
            removable={own.has(person.id)}
            onSave={(hours) => save(person.id, hours)}
          />
        ))}
      </View>
    </Card>
  );
}
