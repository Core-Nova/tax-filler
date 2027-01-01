import { useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { DangerAction } from '../../../components/ConfirmDialog';
import { Field, LinkButton, PrimaryButton, Text } from '../../../components/ui';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import { toHref } from '../../../platform';
import { tabHref } from '../model/tabAreas';
import { useFirm } from '../hooks/FirmProvider';
import { useCopy } from '../../../i18n/useCopy';
import {
  type CallNotice,
  itemsOfLoad,
  useCalls,
  useRecordWrites,
  useRecords,
} from '../hooks/useRecordCalls';
import { formatDate, sofiaDay } from '../../../i18n/dates';
import {
  FIRM_ROLES,
  type AbsenceRow,
  type MemberRow,
  absenceBody,
  absenceProblem,
  absenceRows,
  canManageMembers,
  coverOptions,
  handoverOptions,
  inviteBody,
  inviteProblem,
  memberRows,
  teamProblemKey,
  upcomingAbsences,
} from '../model/team';
import { CallNoticeLine, Caption, ChoiceRow, MultiChoiceRow, Section } from './FileParts';
import { ChipButton, FirmFrame } from './FirmParts';

const keyOf = (p: { status: number; code?: string | undefined }): CallNotice => ({
  key: teamProblemKey(p),
  reload: false,
});

function InviteForm({
  onSend,
  busy,
}: {
  onSend: (email: string, roles: string[]) => Promise<boolean>;
  busy: boolean;
}) {
  const copyOf = useCopy();
  const [email, setEmail] = useState('');
  const [roles, setRoles] = useState<string[]>([]);
  const [shown, setShown] = useState(false);
  const problem = shown ? inviteProblem(email, roles) : null;
  return (
    <View style={{ gap: space.sm }} testID="invite-form">
      <Field
        testID="invite-email"
        label={copyOf('firm.team.invite.email')}
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        keyboardType="email-address"
        {...(problem === 'email' ? { error: copyOf('firm.team.invite.emailInvalid') } : {})}
      />
      <Caption text={copyOf('firm.team.invite.roles')} />
      <MultiChoiceRow
        id="invite-role"
        choices={FIRM_ROLES.map((r) => ({ value: r, label: copyOf(`firm.team.role.${r}`) }))}
        values={roles}
        onToggle={(r) =>
          setRoles((cur) => (cur.includes(r) ? cur.filter((x) => x !== r) : [...cur, r]))
        }
      />
      {problem === 'roles' ? (
        <Text testID="invite-roles-error" accessibilityRole="alert">
          {copyOf('firm.team.invite.rolesMissing')}
        </Text>
      ) : null}
      <PrimaryButton
        testID="invite-send"
        label={copyOf('firm.team.invite.send')}
        loading={busy}
        onPress={() => {
          setShown(true);
          if (inviteProblem(email, roles)) return;
          void onSend(email, roles).then((ok) => {
            if (!ok) return;
            setEmail('');
            setRoles([]);
            setShown(false);
          });
        }}
      />
    </View>
  );
}

function MemberLine({
  row,
  rows,
  manage,
  busy,
  onMove,
  onOpen,
}: {
  row: MemberRow;
  rows: MemberRow[];
  manage: boolean;
  busy: boolean;
  onMove: (row: MemberRow, key: string, handoverTo?: string) => void;
  onOpen: (id: string) => void;
}) {
  const copyOf = useCopy();
  const colors = useColors();
  const { lang } = useI18n();
  const [target, setTarget] = useState('');
  const cover = rows.find((m) => m.id === row.coverId);
  const deactivate = row.actions.find((a) => a.key === 'deactivate');
  const reactivate = row.actions.find((a) => a.key === 'reactivate');
  return (
    <View style={{ gap: space.xs }} testID={`member-${row.id}`}>
      <LinkButton
        align="flex-start"
        testID={`member-open-${row.id}`}
        label={row.name}
        onPress={() => onOpen(row.id)}
      />
      <Text variant="caption" color={colors.textSecondary}>
        {`${row.roles.map((r) => copyOf(`firm.team.role.${r}`)).join(', ')} · ${row.statusLabel}`}
      </Text>
      {row.awayUntil ? (
        <Text testID={`away-${row.id}`} color={colors.warning}>
          {copyOf('firm.team.awayUntil', { date: formatDate(row.awayUntil, lang) })}
          {cover ? ` ${copyOf('firm.team.coveredBy', { name: cover.name })}` : ''}
        </Text>
      ) : null}
      {manage && reactivate ? (
        <ChipButton
          testID={`reactivate-${row.id}`}
          label={copyOf('firm.team.reactivate')}
          disabled={busy}
          onPress={() => onMove(row, reactivate.key)}
        />
      ) : null}
      {manage && deactivate ? (
        <DangerAction
          compact
          testID={`deactivate-${row.id}`}
          confirmTestID={`deactivate-confirm-${row.id}`}
          label={copyOf('firm.team.deactivate')}
          confirmLabel={copyOf('firm.team.deactivateConfirm')}
          message={copyOf('firm.team.handover')}
          disabled={busy}
          busy={busy}
          onConfirm={() => onMove(row, deactivate.key, target || undefined)}
        >
          <View style={{ gap: space.sm }} testID={`handover-${row.id}`}>
            <ChoiceRow
              id={`handover-to-${row.id}`}
              choices={handoverOptions(rows, row.id).map((m) => ({ value: m.id, label: m.name }))}
              value={target}
              onChange={setTarget}
              none={copyOf('firm.team.handoverNone')}
            />
          </View>
        </DangerAction>
      ) : null}
    </View>
  );
}

function AbsenceForm({
  rows,
  busy,
  onAdd,
}: {
  rows: MemberRow[];
  busy: boolean;
  onAdd: (body: Record<string, unknown>) => Promise<boolean>;
}) {
  const copyOf = useCopy();
  const [form, setForm] = useState({ memberId: '', startsOn: '', endsOn: '', coverId: '' });
  const [shown, setShown] = useState(false);
  const problem = shown ? absenceProblem(form) : null;
  const people = rows.filter((m) => m.active).map((m) => ({ value: m.id, label: m.name }));
  const covers = coverOptions(rows).map((m) => ({ value: m.id, label: m.name }));
  return (
    <View style={{ gap: space.sm }} testID="absence-form">
      <Caption text={copyOf('firm.team.absence.member')} />
      <ChoiceRow
        id="absence-member"
        choices={people}
        value={form.memberId}
        onChange={(memberId) => setForm({ ...form, memberId })}
      />
      <Field
        testID="absence-from"
        label={copyOf('firm.team.absence.from')}
        value={form.startsOn}
        onChangeText={(startsOn) => setForm({ ...form, startsOn })}
        autoCapitalize="none"
      />
      <Field
        testID="absence-to"
        label={copyOf('firm.team.absence.to')}
        value={form.endsOn}
        onChangeText={(endsOn) => setForm({ ...form, endsOn })}
        autoCapitalize="none"
        {...(problem === 'dates' ? { error: copyOf('firm.team.absence.datesInvalid') } : {})}
      />
      <Caption text={copyOf('firm.team.absence.cover')} />
      <ChoiceRow
        id="absence-cover"
        choices={covers}
        value={form.coverId}
        onChange={(coverId) => setForm({ ...form, coverId })}
        none={copyOf('firm.team.absence.noCover')}
      />
      {problem === 'member' || problem === 'cover' ? (
        <Text testID="absence-error" accessibilityRole="alert">
          {copyOf(
            problem === 'member'
              ? 'firm.team.absence.memberMissing'
              : 'firm.team.absence.coverSame',
          )}
        </Text>
      ) : null}
      <PrimaryButton
        testID="absence-save"
        label={copyOf('firm.team.absence.save')}
        loading={busy}
        onPress={() => {
          setShown(true);
          if (absenceProblem(form)) return;
          void onAdd(absenceBody(form)).then((ok) => {
            if (ok) {
              setForm({ memberId: '', startsOn: '', endsOn: '', coverId: '' });
              setShown(false);
            }
          });
        }}
      />
    </View>
  );
}

type Writes = ReturnType<typeof useRecordWrites>;
type Calls = ReturnType<typeof useCalls>;

function InvitesSection({
  load,
  writes,
  calls,
}: {
  load: ReturnType<typeof useRecords>;
  writes: Writes;
  calls: Calls;
}) {
  const copyOf = useCopy();
  const colors = useColors();
  const { lang } = useI18n();
  const open = itemsOfLoad(load.state).filter((i) => i.status.key === 'open');
  return (
    <Section
      id="team-invites"
      title={copyOf('firm.team.invites')}
      failed={load.state.status === 'error'}
      onRetry={load.reload}
    >
      {open.map((invite) => {
        const d = invite.data as { roles?: string[]; expiresAt?: string };
        return (
          <View key={invite.id} testID={`invite-${invite.id}`} style={{ gap: space.xs }}>
            <Text>{(d.roles ?? []).map((r) => copyOf(`firm.team.role.${r}`)).join(', ')}</Text>
            <Text variant="caption" color={colors.textSecondary}>
              {copyOf('firm.team.expires', { date: formatDate(d.expiresAt ?? '', lang) })}
            </Text>
            {invite.actions.some((a) => a.kind === 'delete') ? (
              <DangerAction
                compact
                testID={`invite-cancel-${invite.id}`}
                label={copyOf('firm.team.invite.cancel')}
                disabled={calls.busy}
                onConfirm={() => void writes.remove(invite)}
              />
            ) : null}
          </View>
        );
      })}
      <InviteForm
        busy={calls.busy}
        onSend={(email, roles) => writes.create(inviteBody(email, roles))}
      />
    </Section>
  );
}

function AbsencesSection({
  load,
  rows,
  absences,
  today,
  writes,
  calls,
}: {
  load: ReturnType<typeof useRecords>;
  rows: MemberRow[];
  absences: AbsenceRow[];
  today: string;
  writes: Writes;
  calls: Calls;
}) {
  const copyOf = useCopy();
  const colors = useColors();
  const { lang } = useI18n();
  const records = itemsOfLoad(load.state);
  return (
    <Section
      id="team-absences"
      title={copyOf('firm.team.absences')}
      failed={load.state.status === 'error'}
      onRetry={load.reload}
    >
      {upcomingAbsences(absences, today).map((a) => {
        const record = records.find((r) => r.id === a.id);
        return (
          <View key={a.id} testID={`absence-${a.id}`} style={{ gap: space.xs }}>
            <Text>
              {copyOf('firm.team.absence.line', {
                name: nameOfMember(rows, a.memberId),
                from: formatDate(a.startsOn, lang),
                to: formatDate(a.endsOn, lang),
              })}
            </Text>
            {a.coverId ? (
              <Text variant="caption" color={colors.textSecondary}>
                {copyOf('firm.team.coveredBy', { name: nameOfMember(rows, a.coverId) })}
              </Text>
            ) : null}
            {a.removable && record ? (
              <DangerAction
                compact
                testID={`absence-remove-${a.id}`}
                label={copyOf('firm.team.absence.remove')}
                disabled={calls.busy}
                onConfirm={() => void writes.remove(record)}
              />
            ) : null}
          </View>
        );
      })}
      <AbsenceForm rows={rows} busy={calls.busy} onAdd={writes.create} />
    </Section>
  );
}

function nameOfMember(rows: MemberRow[], id: string): string {
  return rows.find((m) => m.id === id)?.name ?? id.slice(0, 8);
}

/** Team and cover (AF03, AF05): members with roles, invitations, deactivation with handover, absences with cover. */
export function TeamScreen({ onOpen }: { onOpen: (type: string, id: string) => void }) {
  const copyOf = useCopy();
  const colors = useColors();
  const { me } = useFirm();
  const manage = canManageMembers(me);
  const router = useRouter();
  const members = useRecords('members', { limit: 100 });
  const invites = useRecords('invites', { limit: 100 });
  const absences = useRecords('absences', { limit: 100 });
  const reload = useCallback(() => {
    members.reload();
    invites.reload();
    absences.reload();
  }, [members, invites, absences]);
  const calls = useCalls(reload, keyOf);
  const memberWrites = useRecordWrites('members', calls);
  const inviteWrites = useRecordWrites('invites', calls);
  const absenceWrites = useRecordWrites('absences', calls);
  const today = sofiaDay(new Date());
  const absenceList = useMemo(() => absenceRows(itemsOfLoad(absences.state)), [absences.state]);
  const memberItems = itemsOfLoad(members.state);
  const rows = useMemo(
    () =>
      memberRows(memberItems, absenceList, today, (n) =>
        copyOf('firm.member.numbered', { n: String(n) }),
      ),
    [memberItems, absenceList, today, copyOf],
  );
  return (
    <FirmFrame title={copyOf('firm.team.title')}>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ gap: space.md, paddingBottom: space.xl }}
      >
        <Section
          id="team-members"
          title={copyOf('firm.team.members')}
          failed={members.state.status === 'error'}
          onRetry={members.reload}
        >
          {rows.length === 0 ? (
            <Text color={colors.textSecondary}>{copyOf('firm.team.empty')}</Text>
          ) : null}
          {rows.map((row) => (
            <MemberLine
              key={row.id}
              row={row}
              rows={rows}
              manage={manage}
              busy={calls.busy}
              onMove={(r, key, handoverTo) => {
                const record = memberItems.find((m) => m.id === r.id);
                const action = record?.actions.find((a) => a.key === key);
                if (record && action) {
                  void memberWrites.move(record, action, handoverTo ? { handoverTo } : undefined);
                }
              }}
              onOpen={(id) => onOpen('members', id)}
            />
          ))}
          <CallNoticeLine notice={calls.notice} onReload={reload} />
          <LinkButton
            align="flex-start"
            testID="team-roles-open"
            label={copyOf('firm.team.rolesOpen')}
            onPress={() => {
              router.push(toHref(tabHref('settings', 'roles')));
            }}
          />
        </Section>
        {manage ? <InvitesSection load={invites} writes={inviteWrites} calls={calls} /> : null}
        <AbsencesSection
          load={absences}
          rows={rows}
          absences={absenceList}
          today={today}
          writes={absenceWrites}
          calls={calls}
        />
      </ScrollView>
    </FirmFrame>
  );
}
