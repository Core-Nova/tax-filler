import type { FirmScreen, RecordEnvelope } from '@taxfiller/api-types';
import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { Field, PrimaryButton, Text } from '../../../components/ui';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import { useFirm } from '../hooks/FirmProvider';
import { useCopy } from '../../../i18n/useCopy';
import { useDirectory } from '../hooks/useDirectory';
import { useLoad } from '../../../api/query/useLoad';
import {
  type CallNotice,
  itemsOfLoad,
  useCalls,
  useRecordWrites,
  useRecords,
} from '../hooks/useRecordCalls';
import {
  AUTHORITIES,
  type AuthorityForm,
  type AuthorityRow,
  CAPABILITIES,
  EMPTY_FORM,
  SCOPES,
  authorityBody,
  authorityNotice,
  authorityRow,
  authoritiesOf,
  byExpiryDate,
  formProblem,
  toggled,
} from '../model/authorities';
import { formatDate, sofiaDay } from '../../../i18n/dates';
import { can } from '../model/more';
import { titleOf } from '../model/rows';
import { envelopesOf } from '../model/screens';
import {
  CallNoticeLine,
  Caption,
  ChoiceRow,
  MoveButtons,
  MultiChoiceRow,
  Section,
} from './FileParts';

/** One power of attorney: what it is for, who holds it, what it covers, when it expires (text, not colour alone). */
function PowerRow({
  row,
  holder,
  entity,
  mayWrite,
  calls,
  onMove,
}: {
  row: AuthorityRow;
  holder: string;
  entity: string;
  mayWrite: boolean;
  calls: ReturnType<typeof useCalls>;
  onMove: (
    record: RecordEnvelope,
    action: RecordEnvelope['actions'][number],
    input?: Record<string, string>,
  ) => void;
}) {
  const copyOf = useCopy();
  const colors = useColors();
  const { lang } = useI18n();
  const tone =
    row.state === 'expired'
      ? colors.error
      : row.state === 'soon'
        ? colors.warning
        : colors.textSecondary;
  const covers = row.capabilities.map((c) => copyOf(`firm.auth.cap.${c}`)).join(', ');
  return (
    <View style={{ gap: 2 }} testID={`authority-${row.id}`}>
      <Text variant="answer">
        {entity ? `${entity}: ` : ''}
        {copyOf(`firm.auth.scope.${row.scope}`)}
      </Text>
      <Text color={colors.textSecondary}>{copyOf('firm.auth.holder', { name: holder })}</Text>
      {covers ? (
        <Text color={colors.textSecondary}>{copyOf('firm.auth.covers', { list: covers })}</Text>
      ) : null}
      <Text color={tone} testID={`authority-expiry-${row.id}`}>
        {row.state === 'soon' || row.state === 'expired'
          ? `${copyOf(`firm.auth.badge.${row.state}`)}. `
          : ''}
        {row.expiresOn
          ? copyOf(`firm.auth.expiry.${row.state}`, {
              date: formatDate(row.expiresOn, lang),
              days: String(Math.abs(row.days ?? 0)),
            })
          : copyOf('firm.auth.expiry.none')}
        {` · ${row.record.status.label ?? row.record.status.key}`}
      </Text>
      {mayWrite ? (
        <MoveButtons
          record={row.record}
          busy={calls.busy}
          label={(a) => a.label ?? a.key}
          onMove={onMove}
        />
      ) : null}
    </View>
  );
}

/** Who may file for one entity at one authority, from the derived view; hidden when the view is off (404). */
function FilersLine({
  entityId,
  entity,
  authority,
  nameOf,
}: {
  entityId: string;
  entity: string;
  authority: (typeof AUTHORITIES)[number];
  nameOf: (id: string) => string;
}) {
  const copyOf = useCopy();
  const colors = useColors();
  const { lang } = useI18n();
  const { api } = useFirm();
  const view = useLoad(
    () => api.filingAuthority(entityId, authority),
    `auth:${entityId}:${authority}`,
  );
  if (view.state.status !== 'ready') return null;
  const filers = view.state.data.filers;
  return (
    <View style={{ gap: 2 }} testID={`filers-${entityId}-${authority}`}>
      <Caption
        text={copyOf('firm.auth.whoFiles', {
          entity,
          authority: copyOf(`firm.auth.authority.${authority}`),
        })}
      />
      {filers.length === 0 ? (
        <Text color={colors.textSecondary}>{copyOf('firm.auth.noFiler')}</Text>
      ) : null}
      {filers.map((f) => (
        <Text key={f.memberId} testID={`filer-${entityId}-${authority}-${f.memberId}`}>
          {nameOf(f.memberId)}
          {` · ${copyOf(f.via === 'firm_poa' ? 'firm.auth.viaFirm' : 'firm.auth.viaMember')}`}
          {f.validTo
            ? ` · ${copyOf('firm.auth.until', { date: formatDate(f.validTo, lang) })}`
            : ''}
        </Text>
      ))}
    </View>
  );
}

function NewPower({
  entities,
  people,
  busy,
  onCreate,
}: {
  entities: RecordEnvelope[];
  people: { id: string; name: string }[];
  busy: boolean;
  onCreate: (form: AuthorityForm) => void;
}) {
  const copyOf = useCopy();
  const colors = useColors();
  const [form, setForm] = useState<AuthorityForm>(EMPTY_FORM);
  const [problem, setProblem] = useState<string | null>(null);
  const set = useCallback(
    (patch: Partial<AuthorityForm>) => setForm((f) => ({ ...f, ...patch })),
    [],
  );
  return (
    <View style={{ gap: space.sm }} testID="authority-new">
      <Caption text={copyOf('firm.auth.add')} />
      <Caption text={copyOf('firm.auth.entity')} />
      <ChoiceRow
        id="authority-entity"
        choices={entities.map((e) => ({ value: e.id, label: titleOf(e) }))}
        value={form.entityId}
        onChange={(entityId) => set({ entityId })}
      />
      <Caption text={copyOf('firm.auth.scopePick')} />
      <ChoiceRow
        id="authority-scope"
        choices={SCOPES.map((s) => ({ value: s, label: copyOf(`firm.auth.scope.${s}`) }))}
        value={form.scope}
        onChange={(scope) => set({ scope })}
      />
      <Caption text={copyOf('firm.auth.holderPick')} />
      <ChoiceRow
        id="authority-holder"
        choices={people.map((p) => ({ value: p.id, label: p.name }))}
        value={form.holderId}
        onChange={(holderId) => set({ holderId })}
        none={copyOf('firm.auth.holderFirm')}
      />
      {form.holderId === '' ? null : (
        <Field
          testID="authority-holder-name"
          label={copyOf('firm.auth.holderName')}
          value={form.holderName}
          onChangeText={(holderName) => {
            set({ holderName });
          }}
          maxLength={120}
        />
      )}
      <Caption text={copyOf('firm.auth.capsPick')} />
      <MultiChoiceRow
        id="authority-cap"
        choices={CAPABILITIES.map((c) => ({ value: c, label: copyOf(`firm.auth.cap.${c}`) }))}
        values={form.capabilities}
        onToggle={(c) => set({ capabilities: toggled(form.capabilities, c) })}
      />
      <Field
        testID="authority-expires"
        label={copyOf('firm.auth.expiresOn')}
        value={form.expiresOn}
        onChangeText={(expiresOn) => set({ expiresOn })}
        maxLength={10}
      />
      {problem ? (
        <Text color={colors.error} accessibilityRole="alert" testID="authority-problem">
          {copyOf(problem)}
        </Text>
      ) : null}
      <PrimaryButton
        testID="authority-create"
        label={copyOf('firm.auth.create')}
        loading={busy}
        onPress={() => {
          const wrong = formProblem(form);
          setProblem(wrong);
          if (!wrong) onCreate(form);
        }}
      />
    </View>
  );
}

/**
 * The "Authorities" card of the client file (AF33): the client's powers of attorney with expiry badges (words as well as
 * colour), who may file for each entity at the NRA and the NSSI (the derived view; hidden while `firm.authorities` is off)
 * and, with `poa.write`, adding a power of attorney and moving it on with the server's actions.
 */
export function AuthoritiesCard({
  clientId,
  screen,
  entityId,
}: {
  clientId: string;
  screen: FirmScreen;
  entityId: string | undefined;
}) {
  const copyOf = useCopy();
  const colors = useColors();
  const { me } = useFirm();
  const directory = useDirectory();
  const list = useRecords('poas', { client: clientId, limit: 100 }, clientId);
  const calls = useCalls(list.reload, (p): CallNotice => authorityNotice(p.status));
  const writes = useRecordWrites('poas', calls);
  const entities = envelopesOf(screen, 'entities').filter((e) => !entityId || e.id === entityId);
  const today = sofiaDay(new Date());
  const rows = byExpiryDate(itemsOfLoad(list.state).map((r) => authorityRow(r, today))).filter(
    (r) => !entityId || r.entityId === entityId,
  );
  const mayWrite = can(me, 'poa.write');
  const people = directory.people.filter((p) => !directory.inactive.has(p.id));
  return (
    <Section
      id="client-authorities"
      title={copyOf('firm.auth.title')}
      note={copyOf('firm.auth.note')}
      failed={list.state.status === 'error'}
      onRetry={list.reload}
    >
      {entities.flatMap((e) =>
        AUTHORITIES.filter((a) =>
          rows.some((r) => authoritiesOf(r.scope).includes(a) && r.entityId === e.id),
        ).map((a) => (
          <FilersLine
            key={`${e.id}-${a}`}
            entityId={e.id}
            entity={titleOf(e)}
            authority={a}
            nameOf={directory.memberName}
          />
        )),
      )}
      {list.state.status === 'ready' && rows.length === 0 ? (
        <Text color={colors.textSecondary}>{copyOf('firm.auth.empty')}</Text>
      ) : null}
      {rows.map((row) => (
        <PowerRow
          key={row.id}
          row={row}
          holder={
            row.holderId ? directory.memberName(row.holderId) : copyOf('firm.auth.holderFirm')
          }
          entity={entityTitle(entities, row.entityId)}
          mayWrite={mayWrite}
          calls={calls}
          onMove={(record, action, input) => void writes.move(record, action, input)}
        />
      ))}
      {mayWrite ? (
        <NewPower
          entities={entities}
          people={people}
          busy={calls.busy}
          onCreate={(form) => void writes.create(authorityBody(clientId, form))}
        />
      ) : null}
      <CallNoticeLine notice={calls.notice} onReload={list.reload} testID="authority-notice" />
    </Section>
  );
}

function entityTitle(entities: RecordEnvelope[], id: string | undefined): string {
  const found = entities.length > 1 ? entities.find((e) => e.id === id) : undefined;
  return found ? titleOf(found) : '';
}
