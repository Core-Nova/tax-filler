import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { Card, Field, PrimaryButton, SecondaryButton, Text } from '../../../components/ui';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import { useCopy } from '../../../i18n/useCopy';
import type { useDirectory } from '../hooks/useDirectory';
import { useMeeting } from '../hooks/useMeeting';
import {
  type CalendarMeeting,
  type MeetingAnswer,
  type MeetingForm,
  blankForm,
  bodyOfForm,
  formOf,
  sofiaParts,
} from '../model/calendar';
import { formatDate } from '../../../i18n/dates';
import type { Panel } from '../model/calendarPanel';
import { ChipButton } from './FirmParts';

type Directory = ReturnType<typeof useDirectory>;

function FormFields({
  form,
  onChange,
}: {
  form: MeetingForm;
  onChange: (patch: Partial<MeetingForm>) => void;
}) {
  const copyOf = useCopy();
  return (
    <>
      <Field
        testID="meeting-title"
        label={copyOf('firm.cal.form.title')}
        value={form.title}
        maxLength={200}
        onChangeText={(title) => onChange({ title })}
      />
      <Field
        testID="meeting-day"
        label={copyOf('firm.cal.form.day')}
        value={form.day}
        autoCapitalize="none"
        onChangeText={(day) => onChange({ day })}
      />
      <Field
        testID="meeting-start"
        label={copyOf('firm.cal.form.start')}
        value={form.startTime}
        autoCapitalize="none"
        onChangeText={(startTime) => onChange({ startTime })}
      />
      <Field
        testID="meeting-end"
        label={copyOf('firm.cal.form.end')}
        value={form.endTime}
        autoCapitalize="none"
        onChangeText={(endTime) => onChange({ endTime })}
      />
      <Text variant="label">{copyOf('firm.cal.form.zone')}</Text>
      <Field
        testID="meeting-location"
        label={copyOf('firm.cal.form.location')}
        value={form.location}
        maxLength={200}
        onChangeText={(location) => onChange({ location })}
      />
      <Field
        testID="meeting-video"
        label={copyOf('firm.cal.form.video')}
        value={form.videoUrl}
        autoCapitalize="none"
        keyboardType="url"
        onChangeText={(videoUrl) => onChange({ videoUrl })}
      />
      <Field
        testID="meeting-reminders"
        label={copyOf('firm.cal.form.reminders')}
        value={form.reminders}
        autoCapitalize="none"
        onChangeText={(reminders) => onChange({ reminders })}
      />
    </>
  );
}

function Colleagues({
  form,
  directory,
  me,
  onChange,
}: {
  form: MeetingForm;
  directory: Directory;
  me: string;
  onChange: (patch: Partial<MeetingForm>) => void;
}) {
  const copyOf = useCopy();
  const chosen = new Set(form.attendees.map((a) => a.accountId));
  const toggle = useCallback(
    (id: string) =>
      onChange({
        attendees: chosen.has(id)
          ? form.attendees.filter((a) => a.accountId !== id)
          : [...form.attendees, { accountId: id, kind: 'member' }],
      }),
    [chosen, form.attendees, onChange],
  );
  const others = directory.people.filter((p) => p.id !== me && !directory.inactive.has(p.id));
  if (others.length === 0) return null;
  return (
    <View
      accessibilityRole="group"
      accessibilityLabel={copyOf('firm.cal.form.attendees')}
      style={{ gap: space.sm }}
    >
      <Text variant="label">{copyOf('firm.cal.form.attendees')}</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
        {others.map((p) => (
          <ChipButton
            key={p.id}
            testID={`meeting-attendee-${p.id}`}
            label={p.name}
            selected={chosen.has(p.id)}
            onPress={() => toggle(p.id)}
          />
        ))}
      </View>
    </View>
  );
}

/** The form of a new meeting (`existing` null) or of a change; saving mails the invitations. */
function MeetingFormCard({
  id,
  existing,
  day,
  clientId = '',
  directory,
  mine,
  onDone,
  onClose,
}: {
  mine: string;
  id: string | null;
  existing: CalendarMeeting | null;
  day: string;
  clientId?: string;
  directory: Directory;
  onDone: () => void;
  onClose: () => void;
}) {
  const copyOf = useCopy();
  const colors = useColors();
  const { errorText } = useI18n();
  const flow = useMeeting(id);
  const [form, setForm] = useState<MeetingForm>(
    existing ? formOf(existing) : blankForm(day, clientId),
  );
  const [problem, setProblem] = useState<string | null>(null);
  const { save } = flow;
  const submit = useCallback(async () => {
    const parsed = bodyOfForm(form);
    if ('problem' in parsed) return setProblem(copyOf(`firm.cal.problem.${parsed.problem}`));
    setProblem(null);
    if (await save(parsed.body)) onDone();
  }, [form, save, copyOf, onDone]);
  return (
    <Card>
      <View style={{ gap: space.md }} testID="meeting-form">
        <FormFields form={form} onChange={(patch) => setForm((f) => ({ ...f, ...patch }))} />
        <Colleagues
          form={form}
          directory={directory}
          me={mine}
          onChange={(patch) => setForm((f) => ({ ...f, ...patch }))}
        />
        {problem ? (
          <Text color={colors.error} accessibilityRole="alert" testID="meeting-problem">
            {problem}
          </Text>
        ) : null}
        {flow.error ? (
          <Text color={colors.error} accessibilityRole="alert" testID="meeting-error">
            {errorText(flow.error)}
          </Text>
        ) : null}
        <PrimaryButton
          testID="meeting-save"
          label={copyOf('firm.cal.form.save')}
          loading={flow.busy}
          onPress={submit}
        />
        <SecondaryButton
          testID="meeting-close"
          label={copyOf('firm.cal.form.cancel')}
          onPress={onClose}
        />
      </View>
    </Card>
  );
}

function Answers({
  current,
  busy,
  onAnswer,
}: {
  current: string | undefined;
  busy: boolean;
  onAnswer: (a: MeetingAnswer) => void;
}) {
  const copyOf = useCopy();
  return (
    <View
      accessibilityRole="radiogroup"
      style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}
    >
      {(['accepted', 'tentative', 'declined'] as const).map((a) => (
        <ChipButton
          key={a}
          testID={`meeting-answer-${a}`}
          label={copyOf(
            `firm.cal.detail.${a === 'accepted' ? 'accept' : a === 'declined' ? 'decline' : 'tentative'}`,
          )}
          selected={current === a}
          disabled={busy}
          onPress={() => onAnswer(a)}
        />
      ))}
    </View>
  );
}

function MeetingDetail({
  id,
  directory,
  mine,
  onDone,
  onClose,
}: {
  id: string;
  directory: Directory;
  mine: string;
  onDone: () => void;
  onClose: () => void;
}) {
  const copyOf = useCopy();
  const colors = useColors();
  const { lang, errorText } = useI18n();
  const flow = useMeeting(id);
  const [editing, setEditing] = useState(false);
  const m = flow.meeting;
  if (!m) {
    return flow.error ? (
      <Text color={colors.error} accessibilityRole="alert" testID="meeting-error">
        {errorText(flow.error)}
      </Text>
    ) : null;
  }
  if (editing) {
    return (
      <MeetingFormCard
        id={id}
        existing={m}
        day={sofiaParts(m.start).day}
        directory={directory}
        mine={mine}
        onDone={onDone}
        onClose={() => setEditing(false)}
      />
    );
  }
  const start = sofiaParts(m.start);
  const end = sofiaParts(m.end);
  const cancelled = m.status === 'cancelled';
  const invited = m.myResponse !== undefined && m.organiserId !== mine;
  return (
    <Card>
      <View style={{ gap: space.sm }} testID="meeting-detail">
        <Text variant="answer" accessibilityRole="header" aria-level={2}>
          {m.title}
        </Text>
        <Text>
          {copyOf('firm.cal.detail.when', {
            day: formatDate(start.day, lang),
            start: start.time,
            end: end.time,
          })}
        </Text>
        {m.location ? <Text>{m.location}</Text> : null}
        {m.videoUrl ? <Text testID="meeting-video-link">{m.videoUrl}</Text> : null}
        {cancelled ? (
          <Text testID="meeting-cancelled">{copyOf('firm.cal.detail.cancelledNote')}</Text>
        ) : null}
        <Text variant="label">{copyOf('firm.cal.detail.attendees')}</Text>
        {m.attendees.map((a) => (
          <Text key={a.accountId} testID={`meeting-guest-${a.accountId}`}>
            {`${a.kind === 'member' ? directory.memberName(a.accountId) : copyOf('firm.cal.detail.contact')} · ${copyOf(`firm.cal.response.${a.response}`)}`}
          </Text>
        ))}
        {flow.error ? (
          <Text color={colors.error} accessibilityRole="alert" testID="meeting-error">
            {errorText(flow.error)}
          </Text>
        ) : null}
        {invited && !cancelled ? (
          <Answers
            current={m.myResponse}
            busy={flow.busy}
            onAnswer={(a) => void flow.answer(a).then((r) => r && onDone())}
          />
        ) : null}
        {!cancelled ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
            <SecondaryButton
              testID="meeting-edit"
              label={copyOf('firm.cal.detail.edit')}
              onPress={() => setEditing(true)}
            />
            <SecondaryButton
              testID="meeting-cancel"
              label={copyOf('firm.cal.detail.cancel')}
              onPress={() => void flow.cancel().then((r) => r && onDone())}
            />
          </View>
        ) : null}
        <SecondaryButton
          testID="meeting-close"
          label={copyOf('firm.cal.detail.close')}
          onPress={onClose}
        />
      </View>
    </Card>
  );
}

/** The side panel of the calendar: the form of a new meeting, or one meeting with its answers and changes. */
export function MeetingPanel({
  panel,
  directory,
  mine,
  onDone,
  onClose,
}: {
  panel: NonNullable<Panel>;
  directory: Directory;
  mine: string;
  onDone: () => void;
  onClose: () => void;
}) {
  if (panel.kind === 'new') {
    return (
      <MeetingFormCard
        id={null}
        existing={null}
        day={panel.day}
        {...(panel.clientId ? { clientId: panel.clientId } : {})}
        directory={directory}
        mine={mine}
        onDone={onDone}
        onClose={onClose}
      />
    );
  }
  return (
    <MeetingDetail
      id={panel.id}
      directory={directory}
      mine={mine}
      onDone={onDone}
      onClose={onClose}
    />
  );
}
