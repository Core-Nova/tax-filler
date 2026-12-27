import type { FirmScreen, RecordEnvelope } from '@taxfiller/api-types';
import { type ReactNode, useState } from 'react';
import { View } from 'react-native';
import { DangerAction } from '../../../components/ConfirmDialog';
import { Field, PrimaryButton, Text } from '../../../components/ui';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import { useFirm } from '../hooks/FirmProvider';
import { useCopy } from '../../../i18n/useCopy';
import { useDirectory } from '../hooks/useDirectory';
import {
  type CallNotice,
  itemsOfLoad,
  useCalls,
  useRecordWrites,
  useRecords,
} from '../hooks/useRecordCalls';
import {
  type AssignmentForm,
  CONTACT_ROLES,
  type ContactForm,
  assignmentBody,
  assignmentChoices,
  assignmentForm,
  assignmentProblem,
  contactBody,
  contactProblem,
  factBody,
  filterByEntity,
  rolesOf,
  toggledId,
  withRole,
  withoutRole,
} from '../model/clientFile';
import type { ClientTab } from '../model/clientTabs';
import { MAX_PINNED } from '../model/crm';
import { can } from '../model/more';
import { titleOf } from '../model/rows';
import { envelopesOf } from '../model/screens';
import { CallNoticeLine, Caption, ChoiceRow, MultiChoiceRow, Section } from './FileParts';
import { ReferralCard, RelatedPeopleCard } from './CrmCards';
import { AuthoritiesCard } from './AuthoritiesCard';
import { BridgesCard } from './BridgesCard';
import { JournalImportCard } from './JournalImportCard';
import { storedSizeClass } from '../model/bridges';
import { ClientAccounting } from '../vat/components/ClientAccounting';
import { ClientQuestionnaire } from './ClientQuestionnaire';
import { IndividualProposalCard } from '../../publicPageSettings';
import { PortalAccessCard } from './PortalAccessCard';
import { ClientRegistrationsCard } from './RegistrationsScreen';
import { ServiceSuggestionsCard } from './ServiceSuggestionsCard';
import { ChipButton } from './FirmParts';

const keep = (p: { status: number }): CallNotice => ({
  key:
    p.status === 409 || p.status === 428
      ? 'firm.eng.conflict'
      : p.status === 403
        ? 'firm.guard.forbidden'
        : p.status === 400 || p.status === 422
          ? 'firm.eng.invalid'
          : 'firm.guard.failed',
  reload: p.status === 409,
});

/** A refused pin: a 400 is the limit of pinned facts (AF39), the text being valid on the client already. */
const keepFact = (p: { status: number }): CallNotice =>
  p.status === 400 ? { key: 'firm.file.factLimit', reload: false } : keep(p);

/** A refused assignment: a 400 is a person no longer in the firm or the backup as lead (AF04). */
const keepAssignment = (p: { status: number }): CallNotice =>
  p.status === 400 ? { key: 'firm.file.assignInvalid', reload: false } : keep(p);

function AssignmentCard({ clientId }: { clientId: string }) {
  const copyOf = useCopy();
  const colors = useColors();
  const { me } = useFirm();
  const directory = useDirectory();
  const list = useRecords('assignments', { client: clientId, limit: 1 }, clientId);
  const calls = useCalls(list.reload, keepAssignment);
  const writes = useRecordWrites('assignments', calls);
  const current = itemsOfLoad(list.state)[0];
  const [form, setForm] = useState<AssignmentForm | null>(null);
  const [shown, setShown] = useState(false);
  const draft = form ?? assignmentForm(current);
  const problem = shown ? assignmentProblem(draft) : null;
  const mayAssign = can(me, 'client.assign');
  const saved = assignmentForm(current);
  const choices = assignmentChoices(directory.people, directory.inactive, saved, (name) =>
    copyOf('firm.file.leftFirm', { name }),
  );
  return (
    <Section
      id="client-assignment"
      title={copyOf('firm.file.assignment')}
      failed={list.state.status === 'error'}
      onRetry={list.reload}
    >
      {current ? (
        <View style={{ gap: space.xs }} testID="assignment-current">
          <Text>{copyOf('firm.file.lead', { name: directory.memberName(saved.leadId) })}</Text>
          {saved.backupId ? (
            <Text>
              {copyOf('firm.file.backup', { name: directory.memberName(saved.backupId) })}
            </Text>
          ) : null}
          {saved.teamIds.length > 0 ? (
            <Text>
              {copyOf('firm.file.team', {
                names: saved.teamIds.map(directory.memberName).join(', '),
              })}
            </Text>
          ) : null}
          {saved.restricted ? (
            <Text testID="assignment-restricted" color={colors.warning}>
              {copyOf('firm.file.restrictedOn')}
            </Text>
          ) : null}
        </View>
      ) : (
        <Text color={colors.textSecondary}>{copyOf('firm.file.noAssignment')}</Text>
      )}
      {mayAssign ? (
        <View style={{ gap: space.sm }} testID="assignment-form">
          <Caption text={copyOf('firm.file.leadPick')} />
          <ChoiceRow
            id="assign-lead"
            choices={choices}
            value={draft.leadId}
            onChange={(leadId) => setForm({ ...draft, leadId })}
          />
          <Caption text={copyOf('firm.file.backupPick')} />
          <ChoiceRow
            id="assign-backup"
            choices={choices}
            value={draft.backupId}
            onChange={(backupId) => setForm({ ...draft, backupId })}
            none={copyOf('firm.file.noBackup')}
          />
          <Caption text={copyOf('firm.file.teamPick')} />
          <MultiChoiceRow
            id="assign-team"
            choices={choices}
            values={draft.teamIds}
            onToggle={(id) => setForm({ ...draft, teamIds: toggledId(draft.teamIds, id) })}
          />
          <ChipButton
            testID="assign-restricted"
            label={copyOf(draft.restricted ? 'firm.file.restrictedOn' : 'firm.file.restrictedOff')}
            selected={draft.restricted}
            onPress={() => setForm({ ...draft, restricted: !draft.restricted })}
          />
          <Text variant="caption" color={colors.textSecondary} testID="assign-restricted-note">
            {copyOf('firm.file.restrictedNote')}
          </Text>
          <Text variant="caption" color={colors.textSecondary} testID="assign-firm-owns">
            {copyOf('firm.file.firmOwns')}
          </Text>
          {problem ? (
            <Text testID="assign-error" accessibilityRole="alert">
              {copyOf(`firm.file.${problem}Invalid`)}
            </Text>
          ) : null}
          <PrimaryButton
            testID="assign-save"
            label={copyOf('firm.file.assignSave')}
            loading={calls.busy}
            onPress={() => {
              setShown(true);
              if (assignmentProblem(draft)) return;
              const body = assignmentBody(clientId, draft);
              const call = current
                ? writes.edit(current, { ...body, backupId: draft.backupId || null })
                : writes.create(body);
              void call.then((ok) => {
                if (ok) {
                  setForm(null);
                  setShown(false);
                }
              });
            }}
          />
        </View>
      ) : null}
      <CallNoticeLine notice={calls.notice} onReload={list.reload} testID="assign-notice" />
    </Section>
  );
}

function FactsCard({
  clientId,
  screen,
  entityId,
  onReload,
}: {
  clientId: string;
  screen: FirmScreen;
  entityId: string | undefined;
  onReload: () => void;
}) {
  const copyOf = useCopy();
  const colors = useColors();
  const calls = useCalls(onReload, keepFact);
  const writes = useRecordWrites('facts', calls);
  const [text, setText] = useState('');
  const facts = filterByEntity(envelopesOf(screen, 'facts'), entityId);
  return (
    <Section
      id="client-facts"
      title={copyOf('firm.file.facts')}
      note={copyOf('firm.file.factsNote')}
    >
      <Text variant="caption" color={colors.textSecondary} testID="fact-count">
        {copyOf('firm.file.factCount', {
          n: String(envelopesOf(screen, 'facts').length),
          max: String(MAX_PINNED),
        })}
      </Text>
      {facts.map((fact) => (
        <View key={fact.id} testID={`fact-${fact.id}`} style={{ gap: space.xs }}>
          <Text>{String((fact.data as { text?: string }).text ?? '')}</Text>
          {fact.actions.some((a) => a.kind === 'delete') ? (
            <DangerAction
              compact
              testID={`fact-unpin-${fact.id}`}
              label={copyOf('firm.file.unpin')}
              disabled={calls.busy}
              onConfirm={() => void writes.remove(fact)}
            />
          ) : null}
        </View>
      ))}
      {facts.length === 0 ? (
        <Text color={colors.textSecondary}>{copyOf('firm.client.empty')}</Text>
      ) : null}
      <Field
        testID="fact-text"
        label={copyOf('firm.file.factText')}
        value={text}
        onChangeText={setText}
        maxLength={300}
      />
      <PrimaryButton
        testID="fact-pin"
        label={copyOf('firm.file.pin')}
        loading={calls.busy}
        disabled={text.trim() === ''}
        onPress={() =>
          void writes.create(factBody(clientId, text, entityId)).then((ok) => ok && setText(''))
        }
      />
      <CallNoticeLine notice={calls.notice} onReload={onReload} testID="fact-notice" />
    </Section>
  );
}

/** The name of a company or person of the client, or a short id when it is not in the list. */
function entityLabel(entities: RecordEnvelope[], id: string): string {
  const e = entities.find((x) => x.id === id);
  return e ? titleOf(e) : id.slice(0, 8);
}

function ContactRoles({
  contact,
  entityName,
  busy,
  onSave,
}: {
  contact: RecordEnvelope;
  entityName: (id: string) => string;
  busy: boolean;
  onSave: (contact: RecordEnvelope, roles: ReturnType<typeof rolesOf>) => void;
}) {
  const copyOf = useCopy();
  const colors = useColors();
  const roles = rolesOf(contact);
  return (
    <View style={{ gap: space.xs }} testID={`contact-${contact.id}`}>
      <Text variant="answer">{titleOf(contact)}</Text>
      {roles.map((r, i) => (
        <View
          key={`${r.role}-${r.entityId ?? 'group'}`}
          style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}
        >
          <Text
            color={colors.textSecondary}
          >{`${copyOf(`firm.file.role.${r.role}`)} · ${r.entityId ? entityName(r.entityId) : copyOf('firm.file.wholeGroup')}`}</Text>
          {roles.length > 1 ? (
            <DangerAction
              compact
              testID={`role-remove-${contact.id}-${i}`}
              label={copyOf('firm.file.roleRemove')}
              disabled={busy}
              onConfirm={() => onSave(contact, withoutRole(roles, i))}
            />
          ) : null}
        </View>
      ))}
    </View>
  );
}

function ContactsCard({
  clientId,
  screen,
  entityId,
  onReload,
}: {
  clientId: string;
  screen: FirmScreen;
  entityId: string | undefined;
  onReload: () => void;
}) {
  const copyOf = useCopy();
  const { lang } = useI18n();
  const calls = useCalls(onReload, keep);
  const writes = useRecordWrites('contacts', calls);
  const entities = envelopesOf(screen, 'entities');
  const contacts = filterByEntity(envelopesOf(screen, 'people'), entityId);
  const [form, setForm] = useState<ContactForm>({
    name: '',
    email: '',
    phone: '',
    role: 'owner',
    entityId: '',
  });
  const [shown, setShown] = useState(false);
  const problem = shown ? contactProblem(form) : null;
  const [roleFor, setRoleFor] = useState<{ role: string; entityId: string }>({
    role: 'owner',
    entityId: '',
  });
  const entityChoices = entities.map((e) => ({ value: e.id, label: titleOf(e) }));
  const roleChoices = CONTACT_ROLES.map((r) => ({
    value: r,
    label: copyOf(`firm.file.role.${r}`),
  }));
  return (
    <Section id="client-contacts" title={copyOf('firm.file.contacts')}>
      {contacts.map((c) => (
        <View key={c.id} style={{ gap: space.sm }}>
          <ContactRoles
            contact={c}
            entityName={(id) => entityLabel(entities, id)}
            busy={calls.busy}
            onSave={(contact, roles) => void writes.edit(contact, { roles })}
          />
          <ChipButton
            testID={`role-add-${c.id}`}
            label={copyOf('firm.file.roleAdd', { role: copyOf(`firm.file.role.${roleFor.role}`) })}
            disabled={calls.busy}
            onPress={() =>
              void writes.edit(c, {
                roles: withRole(rolesOf(c), roleFor.role, roleFor.entityId || undefined),
              })
            }
          />
        </View>
      ))}
      <Caption text={copyOf('firm.file.rolePick')} />
      <ChoiceRow
        id="role-pick"
        choices={roleChoices}
        value={roleFor.role}
        onChange={(role) => setRoleFor({ ...roleFor, role })}
      />
      <ChoiceRow
        id="role-entity"
        choices={entityChoices}
        value={roleFor.entityId}
        onChange={(id) => setRoleFor({ ...roleFor, entityId: id })}
        none={copyOf('firm.file.wholeGroup')}
      />
      <Field
        testID="contact-name"
        label={copyOf('firm.file.contactName')}
        value={form.name}
        onChangeText={(name) => setForm({ ...form, name })}
        {...(problem === 'name' ? { error: copyOf('firm.file.nameMissing') } : {})}
      />
      <Field
        testID="contact-email"
        label={copyOf('firm.file.contactEmail')}
        value={form.email}
        onChangeText={(email) => setForm({ ...form, email })}
        autoCapitalize="none"
        keyboardType="email-address"
        {...(problem === 'email' ? { error: copyOf('firm.team.invite.emailInvalid') } : {})}
      />
      <PrimaryButton
        testID="contact-add"
        label={copyOf('firm.file.contactAdd')}
        loading={calls.busy}
        onPress={() => {
          const next = { ...form, role: roleFor.role, entityId: roleFor.entityId };
          setForm(next);
          setShown(true);
          if (contactProblem(next)) return;
          void writes.create(contactBody(clientId, next, lang)).then((ok) => {
            if (ok) {
              setForm({ name: '', email: '', phone: '', role: 'owner', entityId: '' });
              setShown(false);
            }
          });
        }}
      />
      <CallNoticeLine notice={calls.notice} onReload={onReload} testID="contact-notice" />
    </Section>
  );
}

interface FileProps {
  clientId: string;
  screen: FirmScreen;
  entityId: string | undefined;
  onReload: () => void;
}

/** The cards of each tab of the client page; Messages has the conversation instead (in ClientTabParts). */
function cardsOf(tab: ClientTab, { clientId, screen, entityId, onReload }: FileProps): ReactNode {
  switch (tab) {
    case 'overview':
      return (
        <>
          <AssignmentCard clientId={clientId} />
          <FactsCard clientId={clientId} screen={screen} entityId={entityId} onReload={onReload} />
          <ContactsCard
            clientId={clientId}
            screen={screen}
            entityId={entityId}
            onReload={onReload}
          />
          <ServiceSuggestionsCard
            clientId={clientId}
            entities={envelopesOf(screen, 'entities')}
            entityId={entityId}
          />
          <PortalAccessCard clientId={clientId} screen={screen} entityId={entityId} />
          <ReferralCard clientId={clientId} />
          <RelatedPeopleCard clientId={clientId} />
        </>
      );
    case 'work':
      return (
        <>
          <ClientRegistrationsCard clientId={clientId} entityId={entityId ?? ''} />
          <ClientQuestionnaire clientId={clientId} />
        </>
      );
    case 'documents':
      return (
        <>
          <BridgesCard
            clientId={clientId}
            entityId={entityId}
            stored={storedSizeClass(envelopesOf(screen, 'entities'), entityId)}
          />
          <JournalImportCard clientId={clientId} entityId={entityId} />
        </>
      );
    case 'accounting':
      return <ClientAccounting screen={screen} entityId={entityId} />;
    case 'compliance':
      return <AuthoritiesCard clientId={clientId} screen={screen} entityId={entityId} />;
    case 'billing':
      return <IndividualProposalCard clientId={clientId} />;
    default:
      return null;
  }
}

/** The editable parts of one tab of a client file, under its lists (who works on it, facts, contacts, authorities…). */
export function ClientFile({ tab, ...props }: FileProps & { tab: ClientTab }) {
  return (
    <View style={{ gap: space.md, paddingBottom: space.xl }} testID={`client-file-${tab}`}>
      {cardsOf(tab, props)}
    </View>
  );
}
