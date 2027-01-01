import { useCallback, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { Field, PrimaryButton, Text } from '../../../components/ui';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import { useFirm } from '../hooks/FirmProvider';
import { useCopy } from '../../../i18n/useCopy';
import { useDirectory } from '../hooks/useDirectory';
import { useLiveRefresh } from '../hooks/FirmLive';
import { useLoad } from '../../../api/query/useLoad';
import { useCalls, useRecords, itemsOfLoad } from '../hooks/useRecordCalls';
import { formatDate, weekdayName, sofiaDay } from '../../../i18n/dates';
import { can } from '../model/more';
import {
  type EntryForm,
  entryBody,
  entryProblem,
  entryRow,
  hoursText,
  isoWeekOf,
  perDay,
  sheetView,
  shiftWeek,
  timeProblemKey,
  timeStatusText,
  weekDays,
  weekSummary,
} from '../model/time';
import { CallNoticeLine, Caption, ChoiceRow, Section, patchOf } from './FileParts';
import { ChipButton, FirmFrame } from './FirmParts';
import { type ListContext, RecordList, type RowInfo } from './RecordSections';
import { TimerCard } from './TimerControl';

const keyOf = (p: { status: number; code?: string | undefined }) => ({
  key: timeProblemKey(p),
  reload: p.status === 409 || p.status === 428,
});

function EntryFormView({ days, ctx }: { days: string[]; ctx: ListContext }) {
  const copyOf = useCopy();
  const { me } = useFirm();
  const { lang } = useI18n();
  const today = sofiaDay(new Date());
  const start: EntryForm = {
    date: days.includes(today) ? today : (days[0] ?? today),
    duration: '',
    billable: true,
    note: '',
  };
  const [form, setForm] = useState<EntryForm>(start);
  const [shown, setShown] = useState(false);
  const problem = shown ? entryProblem(form) : null;
  const date = days.includes(form.date) ? form.date : (days[0] ?? form.date);
  const set = patchOf(setForm);
  return (
    <View style={{ gap: space.sm }} testID="entry-form">
      <Caption text={copyOf('firm.time.newEntry')} />
      <ChoiceRow
        id="entry-day"
        choices={days.map((d) => ({
          value: d,
          label: `${weekdayName(d, lang).slice(0, 3)} ${formatDate(d, lang).slice(0, 5)}`,
        }))}
        value={date}
        onChange={(d) => set({ date: d })}
      />
      <Field
        testID="entry-duration"
        label={copyOf('firm.time.duration')}
        hint={copyOf('firm.time.durationHint')}
        value={form.duration}
        onChangeText={(duration) => set({ duration })}
        {...(problem === 'duration' ? { error: copyOf('firm.time.durationInvalid') } : {})}
      />
      <Field
        testID="entry-note"
        label={copyOf('firm.time.note')}
        value={form.note}
        onChangeText={(note) => set({ note })}
      />
      <ChipButton
        testID="entry-billable"
        label={copyOf(form.billable ? 'firm.time.billable' : 'firm.time.notBillable')}
        selected={form.billable}
        onPress={() => set({ billable: !form.billable })}
      />
      <PrimaryButton
        testID="entry-save"
        label={copyOf('firm.time.addEntry')}
        loading={ctx.busy}
        onPress={() => {
          setShown(true);
          const next = { ...form, date };
          if (entryProblem(next)) return;
          void ctx.writes.create(entryBody(next, me.memberId)).then((ok) => {
            if (ok) {
              setForm({ ...start, date });
              setShown(false);
            }
          });
        }}
      />
    </View>
  );
}

function MyWeek({ day, onOpen }: { day: string; onOpen: (type: string, id: string) => void }) {
  const copyOf = useCopy();
  const colors = useColors();
  const { api, me } = useFirm();
  const { lang } = useI18n();
  const week = isoWeekOf(day);
  const days = weekDays(day);
  const sheet = useLoad(() => api.timesheet(me.memberId, week), `${week}|${me.memberId}`);
  useLiveRefresh(sheet.reload, ['timesheet']);
  const entries = useRecords('time-entries', { limit: 100, member: me.memberId, week }, week);
  const rows = weekSummary(itemsOfLoad(entries.state).map(entryRow));
  const view = sheet.state.status === 'ready' ? sheetView(sheet.state.data, true, false) : null;
  const refresh = useCallback(() => {
    sheet.reload();
    entries.reload();
  }, [sheet, entries]);
  const calls = useCalls(refresh, keyOf);
  const perDays = perDay(rows.rows, days);
  return (
    <>
      <TimerCard target={{}} anyTarget onLogged={refresh} />
      <Section
        id="week-sheet"
        title={copyOf('firm.time.myWeek', { week })}
        failed={sheet.state.status === 'error'}
        onRetry={sheet.reload}
      >
        <Text testID="week-total">
          {copyOf('firm.time.total', {
            total: hoursText(rows.total),
            billable: hoursText(rows.billable),
          })}
        </Text>
        <Text variant="caption" color={colors.textSecondary} testID="week-days">
          {days
            .map((d, i) => `${weekdayName(d, lang).slice(0, 2)} ${hoursText(perDays[i] ?? 0)}`)
            .join(' · ')}
        </Text>
        {view ? (
          <Text testID="week-status" variant="caption" color={colors.textSecondary}>
            {timeStatusText(view.record.status, copyOf)}
          </Text>
        ) : null}
        {view?.canSubmit ? (
          <PrimaryButton
            testID="week-submit"
            label={copyOf('firm.time.submit')}
            loading={calls.busy}
            onPress={() =>
              void calls.run(() =>
                api.timesheetAction(me.memberId, week, 'submit', view.record.version),
              )
            }
          />
        ) : null}
        <CallNoticeLine notice={calls.notice} onReload={refresh} testID="week-notice" />
      </Section>
      <RecordList
        id="entries"
        title={copyOf('firm.time.entries')}
        type="time-entries"
        params={{ limit: 100, member: me.memberId, week }}
        paramsKey={week}
        keyOf={keyOf}
        onOpen={onOpen}
        empty={copyOf('firm.time.empty')}
        describe={(record): RowInfo => {
          const r = entryRow(record);
          return {
            title: `${formatDate(r.date, lang)} · ${hoursText(r.minutes)}`,
            lines: [
              [
                r.note,
                copyOf(r.billable ? 'firm.time.billable' : 'firm.time.notBillable'),
                timeStatusText(record.status, copyOf),
              ]
                .filter(Boolean)
                .join(' · '),
            ],
            warn: r.locked ? copyOf('firm.time.locked') : undefined,
          };
        }}
        form={(ctx) =>
          view && view.statusKey !== 'open' ? null : <EntryFormView days={days} ctx={ctx} />
        }
      />
    </>
  );
}

function Approvals() {
  const copyOf = useCopy();
  const { api } = useFirm();
  const directory = useDirectory();
  const list = useRecords('timesheets', { limit: 100, status: 'submitted' }, 'submitted');
  useLiveRefresh(list.reload, ['timesheet']);
  const calls = useCalls(list.reload, keyOf);
  const items = itemsOfLoad(list.state);
  return (
    <Section
      id="approvals"
      title={copyOf('firm.time.approvals')}
      note={copyOf('firm.time.approvalsNote')}
      failed={list.state.status === 'error'}
      onRetry={list.reload}
    >
      {items.length === 0 ? (
        <Text testID="approvals-empty">{copyOf('firm.time.noApprovals')}</Text>
      ) : null}
      {items.map((record) => {
        const d = record.data as { memberId?: string; week?: string; totalMinutes?: number };
        const memberId = d.memberId ?? '';
        const week = d.week ?? '';
        return (
          <View key={record.id} testID={`sheet-${record.id}`} style={{ gap: space.xs }}>
            <Text variant="answer">{`${directory.memberName(memberId)} · ${week}`}</Text>
            <Text variant="caption">{hoursText(d.totalMinutes ?? 0)}</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
              <ChipButton
                testID={`sheet-approve-${record.id}`}
                label={copyOf('firm.time.approve')}
                disabled={calls.busy}
                onPress={() =>
                  void calls.run(() =>
                    api.timesheetAction(memberId, week, 'approve', record.version),
                  )
                }
              />
              <ChipButton
                testID={`sheet-sendback-${record.id}`}
                label={copyOf('firm.time.sendBack')}
                disabled={calls.busy}
                onPress={() =>
                  void calls.run(() =>
                    api.timesheetAction(memberId, week, 'sendback', record.version),
                  )
                }
              />
            </View>
          </View>
        );
      })}
      <CallNoticeLine notice={calls.notice} onReload={list.reload} testID="approvals-notice" />
    </Section>
  );
}

/** Time entries and the weekly timesheet: add, submit, and for approvers approve or send back (AF24). */
export function TimeScreen({ onOpen }: { onOpen: (type: string, id: string) => void }) {
  const copyOf = useCopy();
  const { me } = useFirm();
  const { lang } = useI18n();
  const [day, setDay] = useState(sofiaDay(new Date()));
  const days = weekDays(day);
  return (
    <FirmFrame title={copyOf('firm.time.title')}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, alignItems: 'center' }}>
        <ChipButton
          testID="week-prev"
          label={copyOf('firm.time.prev')}
          onPress={() => setDay(shiftWeek(day, -1))}
        />
        <Text testID="week-label">
          {`${isoWeekOf(day)} · ${formatDate(days[0] ?? day, lang)} – ${formatDate(days[6] ?? day, lang)}`}
        </Text>
        <ChipButton
          testID="week-next"
          label={copyOf('firm.time.next')}
          onPress={() => setDay(shiftWeek(day, 1))}
        />
      </View>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ gap: space.md, paddingBottom: space.xl }}
      >
        <MyWeek day={day} onOpen={onOpen} />
        {can(me, 'time.approve') ? <Approvals /> : null}
      </ScrollView>
    </FirmFrame>
  );
}
