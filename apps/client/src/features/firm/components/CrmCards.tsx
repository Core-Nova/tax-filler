import type { RecordEnvelope } from '@taxfiller/api-types';
import { useState } from 'react';
import { View } from 'react-native';
import { DangerAction } from '../../../components/ConfirmDialog';
import { Field, PrimaryButton, Text } from '../../../components/ui';
import { useColors } from '../../../providers';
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
  RELATIONS,
  REFERRAL_SOURCES,
  crmOff,
  referralOf,
  referralPatch,
  relatedBody,
} from '../model/crm';
import { can } from '../model/more';
import { CallNoticeLine, Caption, ChoiceRow, Section } from './FileParts';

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

/** Where the client came from (AF39): a fixed list and a short note, saved on the client group. */
export function ReferralCard({ clientId }: { clientId: string }) {
  const copyOf = useCopy();
  const { api, me } = useFirm();
  const load = useLoad(() => api.get('clients', clientId), `referral:${clientId}`);
  const calls = useCalls(load.reload, keep);
  const writes = useRecordWrites('clients', calls);
  const [draft, setDraft] = useState<{ source: string; note: string } | null>(null);
  if (load.state.status !== 'ready') return null;
  const client: RecordEnvelope = load.state.data;
  const saved = referralOf(client);
  const form = draft ?? saved;
  const mayWrite = can(me, 'client.write') && client.actions.some((a) => a.kind === 'edit');
  return (
    <Section id="client-referral" title={copyOf('firm.referral.title')}>
      {mayWrite ? (
        <View style={{ gap: space.sm }}>
          <Caption text={copyOf('firm.referral.source')} />
          <ChoiceRow
            id="referral-source"
            choices={REFERRAL_SOURCES.map((s) => ({
              value: s,
              label: copyOf(`firm.referral.source.${s}`),
            }))}
            value={form.source}
            onChange={(source) => setDraft({ ...form, source })}
            none={copyOf('firm.referral.none')}
          />
          <Field
            testID="referral-note"
            label={copyOf('firm.referral.note')}
            value={form.note}
            onChangeText={(note) => setDraft({ ...form, note })}
            maxLength={200}
          />
          <PrimaryButton
            testID="referral-save"
            label={copyOf('firm.referral.save')}
            loading={calls.busy}
            onPress={() =>
              void writes
                .edit(client, referralPatch(form.source, form.note))
                .then((ok) => ok && setDraft(null))
            }
          />
        </View>
      ) : (
        <Text testID="referral-read">
          {saved.source
            ? copyOf(`firm.referral.source.${saved.source}`)
            : copyOf('firm.referral.none')}
        </Text>
      )}
      <CallNoticeLine notice={calls.notice} onReload={load.reload} testID="referral-notice" />
    </Section>
  );
}

/** The name of the client a link points at; a client this member may not see stays "hidden", never guessed. */
function relatedName(
  link: RecordEnvelope,
  nameOf: (id: string) => string,
  hidden: string,
  known: ReadonlySet<string>,
) {
  const id = String((link.data as { relatedClientId?: string }).relatedClientId ?? '');
  return id !== '' && known.has(id) ? nameOf(id) : hidden;
}

/** Links to related clients (family, partners): shown only when the firm has the CRM flag on (AF39). */
export function RelatedPeopleCard({ clientId }: { clientId: string }) {
  const copyOf = useCopy();
  const colors = useColors();
  const { me } = useFirm();
  const directory = useDirectory();
  const list = useRecords('related-people', { client: clientId, limit: 100 }, clientId);
  const calls = useCalls(list.reload, keep);
  const writes = useRecordWrites('related-people', calls);
  const [target, setTarget] = useState('');
  const [relation, setRelation] = useState('partner');
  const [label, setLabel] = useState('');
  if (list.state.status === 'error' && crmOff(list.state.code)) return null;
  const links = itemsOfLoad(list.state);
  const known = new Set(directory.clients.map((c) => c.id));
  const choices = directory.clients
    .filter((c) => c.id !== clientId)
    .map((c) => ({ value: c.id, label: c.name }));
  const mayWrite = can(me, 'client.write');
  return (
    <Section
      id="client-related"
      title={copyOf('firm.related.title')}
      note={copyOf('firm.related.note')}
      failed={list.state.status === 'error'}
      onRetry={list.reload}
    >
      {list.state.status === 'ready' && links.length === 0 ? (
        <Text color={colors.textSecondary}>{copyOf('firm.related.empty')}</Text>
      ) : null}
      {links.map((link) => {
        const data = link.data as { relation?: string; label?: string };
        return (
          <View key={link.id} testID={`related-${link.id}`} style={{ gap: space.xs }}>
            <Text>
              {copyOf('firm.related.with', {
                relation: copyOf(`firm.related.relation.${data.relation ?? 'other'}`),
                name: relatedName(link, directory.clientName, copyOf('firm.related.hidden'), known),
              })}
            </Text>
            {data.label ? (
              <Text variant="caption" color={colors.textSecondary}>
                {data.label}
              </Text>
            ) : null}
            {link.actions.some((a) => a.kind === 'delete') ? (
              <DangerAction
                compact
                testID={`related-remove-${link.id}`}
                label={copyOf('firm.related.remove')}
                disabled={calls.busy}
                onConfirm={() => void writes.remove(link)}
              />
            ) : null}
          </View>
        );
      })}
      {mayWrite ? (
        <View style={{ gap: space.sm }} testID="related-form">
          <Caption text={copyOf('firm.related.pick')} />
          <ChoiceRow id="related-target" choices={choices} value={target} onChange={setTarget} />
          <Caption text={copyOf('firm.related.relationPick')} />
          <ChoiceRow
            id="related-relation"
            choices={RELATIONS.map((r) => ({
              value: r,
              label: copyOf(`firm.related.relation.${r}`),
            }))}
            value={relation}
            onChange={setRelation}
          />
          <Field
            testID="related-label"
            label={copyOf('firm.related.label')}
            value={label}
            onChangeText={setLabel}
            maxLength={60}
          />
          <PrimaryButton
            testID="related-add"
            label={copyOf('firm.related.add')}
            loading={calls.busy}
            disabled={target === ''}
            onPress={() =>
              void writes.create(relatedBody(clientId, target, relation, label)).then((ok) => {
                if (ok) {
                  setTarget('');
                  setLabel('');
                }
              })
            }
          />
        </View>
      ) : null}
      <CallNoticeLine notice={calls.notice} onReload={list.reload} testID="related-notice" />
    </Section>
  );
}
