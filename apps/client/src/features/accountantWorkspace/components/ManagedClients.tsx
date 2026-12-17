import { useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { Card, Field, LinkButton, SecondaryButton, Text } from '../../../components/ui';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import type { ClientBusy, ClientsState } from '../hooks/useManagedClients';
import {
  type ManagedClient,
  type NewManagedClient,
  looksLikeEmail,
} from '../model/accountantWorkspace';

export interface ManagedClientsProps {
  state: ClientsState;
  /** Add, archive and invite are shown (own workspace, not a viewer). */
  canManage: boolean;
  busy: ClientBusy;
  switching: string | null;
  /** Text of a refused switch or change (already translated). */
  error: string | undefined;
  wide: boolean;
  onWork: (taxpayerId: string) => void;
  onRetry: () => void;
  onAdd: (client: NewManagedClient) => Promise<boolean>;
  onArchive: (taxpayerId: string, archived: boolean) => void;
  onInvite: (taxpayerId: string, email: string) => Promise<boolean>;
}

const STATUS_TEXT = {
  active: 'aw.client.active',
  archived: 'aw.client.archived',
  claimed: 'aw.client.claimed',
} as const;

/** The form's values as a new client, or null when the label is empty or the address does not look like one. */
function clientInput(name: string, email: string): NewManagedClient | null {
  const label = name.trim();
  const address = email.trim();
  if (label === '' || (address !== '' && !looksLikeEmail(address))) return null;
  return address ? { displayName: label, email: address } : { displayName: label };
}

/** The add-client form: a label and, optionally, the address the claim link goes to. */
function AddClient({ props }: { props: ManagedClientsProps }) {
  const { t } = useI18n();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [invalid, setInvalid] = useState(false);
  return (
    <Card>
      <View style={{ gap: space.sm }} testID="aw-add-client">
        <Text variant="label" accessibilityRole="header">
          {t('aw.add.title')}
        </Text>
        <Field
          testID="aw-add-name"
          label={t('aw.add.name')}
          hint={t('aw.add.nameHint')}
          value={name}
          onChangeText={setName}
          maxLength={200}
          {...(invalid && name.trim() === '' ? { error: t('aw.add.nameMissing') } : {})}
        />
        <Field
          testID="aw-add-email"
          label={t('aw.add.email')}
          hint={t('aw.add.emailHint')}
          value={email}
          onChangeText={setEmail}
          keyboardType="email-address"
          autoCapitalize="none"
          maxLength={254}
          {...(invalid && email.trim() !== '' ? { error: t('aw.add.emailInvalid') } : {})}
        />
        <SecondaryButton
          testID="aw-add-submit"
          label={props.busy === 'new' ? t('common.loading') : t('aw.add.submit')}
          onPress={() => {
            if (props.busy) return;
            const client = clientInput(name, email);
            setInvalid(client === null);
            if (!client) return;
            void props.onAdd(client).then((done) => {
              if (!done) return;
              setName('');
              setEmail('');
            });
          }}
        />
      </View>
    </Card>
  );
}

/** The claim link for one client: the address, then send. */
function InviteForm({ client, props }: { client: ManagedClient; props: ManagedClientsProps }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState('');
  const [invalid, setInvalid] = useState(false);
  const id = client.taxpayerId;
  if (!open) {
    const label = client.invited ? t('aw.invite.again') : t('aw.invite.open');
    return <LinkButton testID={`aw-invite-${id}`} label={label} onPress={() => setOpen(true)} />;
  }
  return (
    <View style={{ gap: space.sm }}>
      <Field
        testID={`aw-invite-email-${id}`}
        label={t('aw.add.email')}
        hint={t('aw.invite.hint')}
        value={email}
        onChangeText={setEmail}
        keyboardType="email-address"
        autoCapitalize="none"
        maxLength={254}
        {...(invalid ? { error: t('aw.add.emailInvalid') } : {})}
      />
      <SecondaryButton
        testID={`aw-invite-send-${id}`}
        label={props.busy === id ? t('common.loading') : t('aw.invite.send')}
        onPress={() => {
          if (props.busy) return;
          const valid = looksLikeEmail(email);
          setInvalid(!valid);
          if (valid) void props.onInvite(id, email.trim()).then((done) => done && setOpen(false));
        }}
      />
    </View>
  );
}

function ClientActions({ client, props }: { client: ManagedClient; props: ManagedClientsProps }) {
  const { t } = useI18n();
  const id = client.taxpayerId;
  const busy = props.switching === id;
  const archived = client.status === 'archived';
  return (
    <View style={{ gap: space.sm }}>
      {client.status === 'active' ? (
        <SecondaryButton
          testID={`aw-work-${id}`}
          label={busy ? t('common.loading') : t('aw.client.work')}
          onPress={() => (props.switching ? undefined : props.onWork(id))}
        />
      ) : null}
      {props.canManage && client.status !== 'claimed' ? (
        <>
          <LinkButton
            testID={`aw-${archived ? 'unarchive' : 'archive'}-${id}`}
            label={t(archived ? 'aw.client.unarchive' : 'aw.client.archive')}
            onPress={() => (props.busy ? undefined : props.onArchive(id, !archived))}
          />
          {archived ? null : <InviteForm client={client} props={props} />}
        </>
      ) : null}
    </View>
  );
}

function ClientRow({ client, props }: { client: ManagedClient; props: ManagedClientsProps }) {
  const { t } = useI18n();
  const colors = useColors();
  const { wide } = props;
  return (
    <Card>
      <View
        testID={`aw-client-${client.taxpayerId}`}
        style={{
          flexDirection: wide ? 'row' : 'column',
          alignItems: wide ? 'center' : 'stretch',
          gap: space.md,
        }}
      >
        <View style={{ flex: 1, gap: space.xs }}>
          <Text variant="answer">{client.displayName}</Text>
          <Text color={colors.textSecondary} testID={`aw-client-status-${client.taxpayerId}`}>
            {t(STATUS_TEXT[client.status])}
            {client.invited && client.status !== 'claimed' ? ` · ${t('aw.client.invited')}` : ''}
          </Text>
        </View>
        <ClientActions client={client} props={props} />
      </View>
    </Card>
  );
}

function ClientsBody({ props }: { props: ManagedClientsProps }) {
  const { t } = useI18n();
  const colors = useColors();
  const { state } = props;
  if (state.kind === 'loading')
    return <ActivityIndicator accessibilityLabel={t('common.loading')} />;
  if (state.kind === 'soon') {
    return (
      <Text color={colors.textSecondary} testID="aw-clients-soon">
        {t('aw.clients.soon')}
      </Text>
    );
  }
  if (state.kind === 'error') {
    return (
      <>
        <Text color={colors.error} accessibilityRole="alert" testID="aw-clients-error">
          {t('aw.clients.failed')}
        </Text>
        <LinkButton
          testID="aw-clients-retry"
          label={t('common.tryAgain')}
          onPress={props.onRetry}
        />
      </>
    );
  }
  return (
    <>
      {props.canManage ? <AddClient props={props} /> : null}
      {state.clients.length === 0 ? (
        <Text color={colors.textSecondary} testID="aw-clients-empty">
          {t('aw.clients.none')}
        </Text>
      ) : (
        state.clients.map((client) => (
          <ClientRow key={client.taxpayerId} client={client} props={props} />
        ))
      )}
    </>
  );
}

/** The managed clients of the selected workspace (AC06): list, add, archive or bring back, claim link, work on one. */
export function ManagedClients(props: ManagedClientsProps) {
  const { t } = useI18n();
  const colors = useColors();
  return (
    <View style={{ gap: space.md }} testID="aw-clients">
      <Text variant="title" accessibilityRole="header">
        {t('aw.clients.title')}
      </Text>
      {props.error ? (
        <Text color={colors.error} accessibilityRole="alert" testID="aw-switch-error">
          {props.error}
        </Text>
      ) : null}
      <ClientsBody props={props} />
    </View>
  );
}
