import type { FirmScreen, RecordEnvelope } from '@taxfiller/api-types';
import { useState } from 'react';
import { View } from 'react-native';
import { DangerAction } from '../../../components/ConfirmDialog';
import { PrimaryButton, Text } from '../../../components/ui';
import { Announcement } from '../../../components/announcer';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import type { FirmApi } from '../api/firmApi';
import { useFirm } from '../hooks/FirmProvider';
import { useCopy } from '../../../i18n/useCopy';
import {
  type CallNotice,
  itemsOfLoad,
  useCalls,
  useRecordWrites,
  useRecords,
} from '../hooks/useRecordCalls';
import { formatDate } from '../../../i18n/dates';
import { can } from '../model/more';
import {
  PORTAL_RIGHTS,
  type PortalRight,
  accessBody,
  accessOf,
  canInvite,
  invitedOn,
  moveOf,
  portalNotice,
  rightsOf,
  statusOf,
  toggledRight,
  wasInvited,
} from '../model/portalAccess';
import { filterByEntity } from '../model/clientFile';
import { titleOf } from '../model/rows';
import { envelopesOf } from '../model/screens';
import { CallNoticeLine, Section } from './FileParts';
import { ChipButton } from './FirmParts';

type Calls = ReturnType<typeof useCalls>;

function AccessDetails({ access }: { access: RecordEnvelope }) {
  const copyOf = useCopy();
  const { lang } = useI18n();
  const colors = useColors();
  const status = statusOf(access);
  const day = invitedOn(access);
  const rights = rightsOf(access);
  return (
    <View style={{ gap: 2 }}>
      <Text testID={`portal-status-${access.id}`}>{copyOf(`firm.portal.status.${status}`)}</Text>
      {day ? (
        <Text color={colors.textSecondary} testID={`portal-invited-${access.id}`}>
          {copyOf('firm.portal.invitedOn', { date: formatDate(day, lang) })}
        </Text>
      ) : status === 'invited' ? (
        <Text color={colors.textSecondary}>{copyOf('firm.portal.notInvitedYet')}</Text>
      ) : null}
      {rights.length > 0 ? (
        <Text color={colors.textSecondary}>
          {copyOf('firm.portal.rights', {
            rights: rights.map((r) => copyOf(`firm.portal.right.${r}`)).join(', '),
          })}
        </Text>
      ) : null}
    </View>
  );
}

function AccessActions({
  access,
  calls,
  onInvite,
  onMove,
  sent,
}: {
  access: RecordEnvelope;
  calls: Calls;
  onInvite: () => void;
  onMove: (key: 'remove' | 'reinvite') => void;
  sent: boolean;
}) {
  const copyOf = useCopy();
  const colors = useColors();
  return (
    <View style={{ gap: space.xs }}>
      {canInvite(access) ? (
        <PrimaryButton
          testID={`portal-invite-${access.id}`}
          label={copyOf(wasInvited(access) ? 'firm.portal.again' : 'firm.portal.invite')}
          loading={calls.busy}
          onPress={onInvite}
        />
      ) : null}
      {moveOf(access, 'remove') ? (
        <DangerAction
          compact
          testID={`portal-remove-${access.id}`}
          label={copyOf('firm.portal.remove')}
          disabled={calls.busy}
          onConfirm={() => onMove('remove')}
        />
      ) : null}
      {moveOf(access, 'reinvite') ? (
        <ChipButton
          testID={`portal-reinvite-${access.id}`}
          label={copyOf('firm.portal.reinvite')}
          disabled={calls.busy}
          onPress={() => onMove('reinvite')}
        />
      ) : null}
      {sent ? (
        <>
          <Text color={colors.success} testID={`portal-sent-${access.id}`}>
            {copyOf('firm.portal.sent')}
          </Text>
          <Announcement message={copyOf('firm.portal.sent')} />
        </>
      ) : null}
    </View>
  );
}

function PrepareAccess({
  busy,
  onPrepare,
  contactId,
}: {
  busy: boolean;
  onPrepare: (rights: PortalRight[]) => void;
  contactId: string;
}) {
  const copyOf = useCopy();
  const [rights, setRights] = useState<PortalRight[]>([]);
  return (
    <View style={{ gap: space.xs }}>
      <Text variant="caption">{copyOf('firm.portal.rightsPick')}</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xs }}>
        {PORTAL_RIGHTS.map((right) => (
          <ChipButton
            key={right}
            testID={`portal-right-${contactId}-${right}`}
            label={copyOf(`firm.portal.right.${right}`)}
            selected={rights.includes(right)}
            onPress={() => setRights(toggledRight(rights, right))}
          />
        ))}
      </View>
      <PrimaryButton
        testID={`portal-prepare-${contactId}`}
        label={copyOf('firm.portal.prepare')}
        loading={busy}
        onPress={() => onPrepare(rights)}
      />
    </View>
  );
}

/** Mails the invitation of an access; true when it was sent. */
function sendInvitation(calls: Calls, api: FirmApi, record: RecordEnvelope): Promise<boolean> {
  return calls.run(() => api.invitePortalAccess(record.id, record.version));
}

/** Removes an access, or brings a removed one back to invited, with the move the server offers. */
async function moveAccess(
  writes: ReturnType<typeof useRecordWrites>,
  record: RecordEnvelope,
  key: 'remove' | 'reinvite',
): Promise<void> {
  const action = moveOf(record, key);
  if (action) await writes.move(record, action);
}

function ContactAccess({
  clientId,
  contact,
  access,
  mayWrite,
  calls,
}: {
  clientId: string;
  contact: RecordEnvelope;
  access: RecordEnvelope | undefined;
  mayWrite: boolean;
  calls: Calls;
}) {
  const copyOf = useCopy();
  const colors = useColors();
  const { api } = useFirm();
  const writes = useRecordWrites('portal-access', calls);
  const [sentFor, setSentFor] = useState<string | null>(null);
  return (
    <View style={{ gap: space.xs }} testID={`portal-contact-${contact.id}`}>
      <Text variant="answer">{titleOf(contact)}</Text>
      {access ? (
        <>
          <AccessDetails access={access} />
          {mayWrite ? (
            <AccessActions
              access={access}
              calls={calls}
              sent={sentFor === access.id}
              onInvite={() => {
                setSentFor(null);
                void sendInvitation(calls, api, access).then((ok) => ok && setSentFor(access.id));
              }}
              onMove={(key) => {
                setSentFor(null);
                void moveAccess(writes, access, key);
              }}
            />
          ) : null}
        </>
      ) : mayWrite ? (
        <PrepareAccess
          contactId={contact.id}
          busy={calls.busy}
          onPrepare={(rights) => void writes.create(accessBody(clientId, contact.id, rights))}
        />
      ) : (
        <Text color={colors.textSecondary}>{copyOf('firm.portal.none')}</Text>
      )}
    </View>
  );
}

/**
 * Portal access of the contacts of a client group: the status (invited, active, removed), the day of the invitation
 * and, for a member with `client.write`, "Invite to the portal" / "Send again" (shown from the record's `invite`
 * action), preparing an access and removing it. Errors: no address, the sign-in service down, a record that changed.
 */
export function PortalAccessCard({
  clientId,
  screen,
  entityId,
}: {
  clientId: string;
  screen: FirmScreen;
  entityId: string | undefined;
}) {
  const copyOf = useCopy();
  const { me } = useFirm();
  const list = useRecords('portal-access', { client: clientId, limit: 100 }, clientId);
  const calls = useCalls(list.reload, (p): CallNotice => portalNotice(p));
  const contacts = filterByEntity(envelopesOf(screen, 'people'), entityId);
  const accesses = itemsOfLoad(list.state);
  return (
    <Section
      id="client-portal-access"
      title={copyOf('firm.portal.title')}
      note={copyOf('firm.portal.note')}
      failed={list.state.status === 'error'}
      onRetry={list.reload}
    >
      {contacts.map((contact) => (
        <ContactAccess
          key={contact.id}
          clientId={clientId}
          contact={contact}
          access={accessOf(accesses, contact.id)}
          mayWrite={can(me, 'client.write')}
          calls={calls}
        />
      ))}
      <CallNoticeLine notice={calls.notice} onReload={list.reload} testID="portal-notice" />
    </Section>
  );
}
