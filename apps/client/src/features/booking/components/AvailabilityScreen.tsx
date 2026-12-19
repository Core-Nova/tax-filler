import { useCallback, useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { Card, Field, PrimaryButton, Text } from '../../../components/ui';
import { useColors } from '../../../providers';
import { space } from '../../../theme/tokens';
import { FirmFrame, LoadGate } from '../../firm/components/FirmParts';
import { WithFirmPeople } from '../../firm/components/FirmPeople';
import { useCopy } from '../../../i18n/useCopy';
import { useLoad } from '../../../api/query/useLoad';
import { canSeeSettings } from '../../firm';
import { useBookingApi } from '../api/bookingApi';
import {
  type BookingRules,
  type BookingSetup,
  LIMITS,
  WEEKDAYS,
  type WorkInterval,
  dayText,
  parseDay,
  parseWhole,
} from '../model/booking';

type Note = 'saved' | 'invalid' | 'failed' | null;

const FIELDS = [
  'slotMinutes',
  'bufferMinutes',
  'horizonWeeks',
  'noticeHours',
  'cancelHours',
] as const;

function NoteText({ note }: { note: Note }) {
  const copyOf = useCopy();
  const colors = useColors();
  if (!note) return null;
  return (
    <Text
      color={note === 'saved' ? colors.textSecondary : colors.error}
      accessibilityRole="alert"
      testID="availability-note"
    >
      {copyOf(`firm.avail.note.${note}`)}
    </Text>
  );
}

/** The firm's rules: slot length, buffer, horizon, notice and cancel window. A partner edits, the rest read. */
function RulesCard({
  rules,
  editable,
  onSave,
}: {
  rules: BookingRules;
  editable: boolean;
  onSave: (rules: BookingRules) => Promise<boolean>;
}) {
  const copyOf = useCopy();
  const [text, setText] = useState<Record<(typeof FIELDS)[number], string>>(() => ({
    slotMinutes: String(rules.slotMinutes),
    bufferMinutes: String(rules.bufferMinutes),
    horizonWeeks: String(rules.horizonWeeks),
    noticeHours: String(rules.noticeHours),
    cancelHours: String(rules.cancelHours),
  }));
  const [note, setNote] = useState<Note>(null);
  const save = useCallback(async () => {
    const parsed = FIELDS.map((f) => parseWhole(text[f], LIMITS[f][0], LIMITS[f][1]));
    if (parsed.some((n) => n === null)) return setNote('invalid');
    const [slotMinutes, bufferMinutes, horizonWeeks, noticeHours, cancelHours] = parsed as number[];
    const ok = await onSave({
      slotMinutes: slotMinutes as number,
      bufferMinutes: bufferMinutes as number,
      horizonWeeks: horizonWeeks as number,
      noticeHours: noticeHours as number,
      cancelHours: cancelHours as number,
    });
    setNote(ok ? 'saved' : 'failed');
  }, [text, onSave]);
  return (
    <Card>
      <View style={{ gap: space.sm }} testID="availability-rules">
        <Text variant="answer" accessibilityRole="header" aria-level={2}>
          {copyOf('firm.avail.rules')}
        </Text>
        {FIELDS.map((f) => (
          <Field
            key={f}
            testID={`rule-${f}`}
            label={copyOf(`firm.avail.rule.${f}`, {
              min: String(LIMITS[f][0]),
              max: String(LIMITS[f][1]),
            })}
            value={text[f]}
            keyboardType="number-pad"
            editable={editable}
            onChangeText={(v) => setText((prev) => ({ ...prev, [f]: v }))}
          />
        ))}
        {editable ? (
          <PrimaryButton testID="rules-save" label={copyOf('firm.avail.save')} onPress={save} />
        ) : (
          <Text>{copyOf('firm.avail.partnerOnly')}</Text>
        )}
        <NoteText note={note} />
      </View>
    </Card>
  );
}

/** One member's week as a text field per day (`09:00-12:00, 13:00-17:00`; empty is a day off). */
function HoursCard({
  title,
  testID,
  intervals,
  onSave,
}: {
  title: string;
  testID: string;
  intervals: WorkInterval[];
  onSave: (intervals: WorkInterval[]) => Promise<boolean>;
}) {
  const copyOf = useCopy();
  const [text, setText] = useState<Record<number, string>>(() =>
    Object.fromEntries(WEEKDAYS.map((d) => [d, dayText(intervals, d)])),
  );
  const [note, setNote] = useState<Note>(null);
  const save = useCallback(async () => {
    const week: WorkInterval[] = [];
    for (const day of WEEKDAYS) {
      const parsed = parseDay(text[day] ?? '', day);
      if (parsed === null) return setNote('invalid');
      week.push(...parsed);
    }
    setNote((await onSave(week)) ? 'saved' : 'failed');
  }, [text, onSave]);
  return (
    <Card>
      <View style={{ gap: space.sm }} testID={testID}>
        <Text variant="answer" accessibilityRole="header" aria-level={2}>
          {title}
        </Text>
        {WEEKDAYS.map((day) => (
          <Field
            key={day}
            testID={`${testID}-day-${day}`}
            label={copyOf(`firm.avail.day.${day}`)}
            value={text[day] ?? ''}
            placeholder="09:00-12:00, 13:00-17:00"
            onChangeText={(v) => setText((prev) => ({ ...prev, [day]: v }))}
          />
        ))}
        <PrimaryButton testID={`${testID}-save`} label={copyOf('firm.avail.save')} onPress={save} />
        <NoteText note={note} />
      </View>
    </Card>
  );
}

interface BodyProps {
  setup: BookingSetup;
  reload: () => void;
  me: Parameters<typeof canSeeSettings>[0];
  people: { id: string; name: string }[];
}

function Body({ setup, reload, me, people }: BodyProps) {
  const copyOf = useCopy();
  const api = useBookingApi();
  const manager = canSeeSettings(me);
  const ownId = me.memberId ?? '';
  const hoursOf = useCallback(
    (member: string) => setup.members.find((m) => m.memberId === member)?.intervals ?? [],
    [setup],
  );
  const run = useCallback(
    async (work: () => Promise<void>) => {
      try {
        await work();
        reload();
        return true;
      } catch {
        return false;
      }
    },
    [reload],
  );
  const others = manager ? people.filter((p) => p.id !== ownId) : [];
  return (
    <ScrollView
      style={{ flex: 1 }}
      contentContainerStyle={{ gap: space.md, paddingBottom: space.xl }}
    >
      <Text>{copyOf('firm.avail.intro')}</Text>
      <RulesCard
        key={JSON.stringify(setup.settings)}
        rules={setup.settings}
        editable={manager}
        onSave={(rules) => run(() => api.saveRules(rules))}
      />
      {ownId ? (
        <HoursCard
          key={`own-${JSON.stringify(hoursOf(ownId))}`}
          testID="hours-own"
          title={copyOf('firm.avail.mine')}
          intervals={hoursOf(ownId)}
          onSave={(week) => run(() => api.saveHours(ownId, week))}
        />
      ) : null}
      {others.map((person) => (
        <HoursCard
          key={`${person.id}-${JSON.stringify(hoursOf(person.id))}`}
          testID={`hours-${person.id}`}
          title={copyOf('firm.avail.member', { name: person.name })}
          intervals={hoursOf(person.id)}
          onSave={(week) => run(() => api.saveHours(person.id, week))}
        />
      ))}
    </ScrollView>
  );
}

/**
 * The firm's availability for the client booking link (AF17, flags `firm.booking` and `firm.calendar`): the rules of
 * the slots (a partner sets them) and the weekly working hours of each member (their own; a partner anyone's). While the
 * flags are off for the firm the read answers 404 and the screen says booking is not on.
 */
export function AvailabilityScreen() {
  const api = useBookingApi();
  const copyOf = useCopy();
  const { state, reload } = useLoad(() => api.setup());
  const [off, setOff] = useState(false);
  useEffect(() => {
    setOff(state.status === 'error' && state.code === 'not_found');
  }, [state]);
  return (
    <FirmFrame title={copyOf('firm.avail.title')}>
      {off ? (
        <Text testID="availability-off">{copyOf('firm.avail.off')}</Text>
      ) : (
        <LoadGate load={state} onRetry={reload}>
          {(setup) => (
            <WithFirmPeople>
              {({ me, people }) => <Body setup={setup} reload={reload} me={me} people={people} />}
            </WithFirmPeople>
          )}
        </LoadGate>
      )}
    </FirmFrame>
  );
}
