import type { RecordEnvelope } from '@taxfiller/api-types';
import { useState } from 'react';
import { View } from 'react-native';
import { useLoad } from '../../../api/query/useLoad';
import { DangerAction } from '../../../components/ConfirmDialog';
import { Field, Text } from '../../../components/ui';
import { useCopy } from '../../../i18n/useCopy';
import { useColors } from '../../../providers';
import { space } from '../../../theme/tokens';
import { useFirm } from '../hooks/FirmProvider';
import {
  AML_DOCUMENT_KINDS,
  type AmlDocumentKind,
  amlChoices,
  confidentialOf,
  evidenceBody,
} from '../model/confidential';
import { can } from '../model/more';
import { Caption, ChoiceRow } from './FileParts';
import { ChipButton } from './FirmParts';
import type { ListContext } from './RecordSections';

/** The "Confidential" badge of a file; evidence of an AML file says so, because that mark cannot be taken away. */
export function ConfidentialBadge({ record }: Readonly<{ record: RecordEnvelope }>) {
  const copyOf = useCopy();
  const colors = useColors();
  const { confidential, reason } = confidentialOf(record);
  if (!confidential) return null;
  return (
    <Text variant="label" color={colors.warning} testID={`file-confidential-${record.id}`}>
      {copyOf(reason === 'aml_evidence' ? 'firm.doc.conf.badgeEvidence' : 'firm.doc.conf.badge')}
    </Text>
  );
}

/**
 * Marks a file confidential (after a question that says it stops sharing with the portal contact) or takes the
 * firm's own mark away. Evidence of an AML file has no control, only the reason. Needs `job.write`.
 */
export function ConfidentialControl({
  record,
  ctx,
}: Readonly<{ record: RecordEnvelope; ctx: ListContext }>) {
  const copyOf = useCopy();
  const colors = useColors();
  const { api, me } = useFirm();
  const { confidential, reason } = confidentialOf(record);
  if (!can(me, 'job.write')) return null;
  if (reason === 'aml_evidence') {
    return (
      <Text variant="caption" color={colors.textSecondary} testID={`file-conf-fixed-${record.id}`}>
        {copyOf('firm.doc.conf.evidenceFixed')}
      </Text>
    );
  }
  if (confidential) {
    return (
      <ChipButton
        testID={`file-unmark-${record.id}`}
        label={copyOf('firm.doc.conf.unmark')}
        disabled={ctx.busy}
        onPress={() => {
          void ctx.calls.run(() => api.unmarkFileConfidential(record.id, record.version));
        }}
      />
    );
  }
  return (
    <DangerAction
      compact
      testID={`file-mark-${record.id}`}
      label={copyOf('firm.doc.conf.mark')}
      title={copyOf('firm.doc.conf.markTitle')}
      message={copyOf('firm.doc.conf.markMessage')}
      confirmLabel={copyOf('firm.doc.conf.markConfirm')}
      disabled={ctx.busy}
      onConfirm={() => {
        void ctx.calls.run(() => api.markFileConfidential(record.id, record.version));
      }}
    />
  );
}

/** Why the share control of a confidential file is off. */
export function ShareReason({ record }: Readonly<{ record: RecordEnvelope }>) {
  const copyOf = useCopy();
  const colors = useColors();
  return (
    <Text variant="caption" color={colors.textSecondary} testID={`file-share-reason-${record.id}`}>
      {copyOf('firm.doc.conf.noShare')}
    </Text>
  );
}

function EvidencePanel({
  record,
  ctx,
  onClose,
}: Readonly<{
  record: RecordEnvelope;
  ctx: ListContext;
  onClose: () => void;
}>) {
  const copyOf = useCopy();
  const colors = useColors();
  const { api } = useFirm();
  const clientId = (record.data as { clientId?: string }).clientId ?? '';
  const [amlId, setAmlId] = useState('');
  const [kind, setKind] = useState<AmlDocumentKind>('other');
  const [expiresOn, setExpiresOn] = useState('');
  const [dayError, setDayError] = useState(false);
  const list = useLoad(
    () => api.list('aml-files', { client: clientId, limit: 100 }),
    `evidence:${clientId}`,
  );
  const choices = list.state.status === 'ready' ? amlChoices(list.state.data.items) : [];
  const chosen = choices.find((c) => c.id === amlId);
  const expiryError = dayError ? { error: copyOf('firm.doc.conf.expiresInvalid') } : {};
  return (
    <View style={{ gap: space.sm }} testID={`evidence-${record.id}`}>
      <Caption text={copyOf('firm.doc.conf.amlFile')} />
      {list.state.status === 'error' ? (
        <Text color={colors.warning}>{copyOf('firm.partial')}</Text>
      ) : null}
      {list.state.status === 'ready' && choices.length === 0 ? (
        <Text color={colors.textSecondary} testID={`evidence-empty-${record.id}`}>
          {copyOf('firm.doc.conf.noAml')}
        </Text>
      ) : null}
      <ChoiceRow
        id={`evidence-aml-${record.id}`}
        choices={choices.map((c, i) => ({
          value: c.id,
          label: copyOf('firm.doc.conf.amlChoice', { n: String(i + 1), status: c.statusLabel }),
        }))}
        value={amlId}
        onChange={setAmlId}
      />
      <Caption text={copyOf('firm.doc.conf.kind')} />
      <ChoiceRow
        id={`evidence-kind-${record.id}`}
        choices={AML_DOCUMENT_KINDS.map((k) => ({
          value: k,
          label: copyOf(`firm.doc.conf.kind.${k}`),
        }))}
        value={kind}
        onChange={(v) => {
          setKind(v as AmlDocumentKind);
        }}
      />
      {kind === 'id_card' ? (
        <Field
          testID={`evidence-expires-${record.id}`}
          label={copyOf('firm.doc.conf.expiresOn')}
          value={expiresOn}
          onChangeText={(v) => {
            setExpiresOn(v);
            setDayError(false);
          }}
          {...expiryError}
        />
      ) : null}
      <DangerAction
        compact
        testID={`evidence-attach-${record.id}`}
        label={copyOf('firm.doc.conf.attach')}
        title={copyOf('firm.doc.conf.attachTitle')}
        message={copyOf('firm.doc.conf.attachMessage')}
        confirmLabel={copyOf('firm.doc.conf.attachConfirm')}
        disabled={ctx.busy || !chosen}
        onConfirm={() => {
          if (!chosen) return;
          const evidence = evidenceBody(record.id, kind, expiresOn);
          if (!evidence.ok) {
            setDayError(true);
            return;
          }
          const run = ctx.calls.run(() =>
            api.addAmlDocument(chosen.id, chosen.version, evidence.body),
          );
          void run.then((ok) => {
            if (ok) onClose();
          });
        }}
      />
      <ChipButton
        testID={`evidence-cancel-${record.id}`}
        label={copyOf('firm.doc.cancel')}
        onPress={onClose}
      />
    </View>
  );
}

/** "Attach as evidence": picks one of the client's AML files and what the file is there (needs `aml.write`). */
export function EvidenceAction({
  record,
  ctx,
}: Readonly<{ record: RecordEnvelope; ctx: ListContext }>) {
  const copyOf = useCopy();
  const { me } = useFirm();
  const [open, setOpen] = useState(false);
  const clientId = (record.data as { clientId?: string }).clientId;
  const mayAttach = can(me, 'aml.write') && can(me, 'job.write') && Boolean(clientId);
  if (!mayAttach) return null;
  return (
    <View style={{ gap: space.sm }}>
      <ChipButton
        testID={`file-evidence-${record.id}`}
        label={copyOf('firm.doc.conf.attach')}
        selected={open}
        disabled={ctx.busy}
        onPress={() => {
          setOpen((o) => !o);
        }}
      />
      {open ? (
        <EvidencePanel
          record={record}
          ctx={ctx}
          onClose={() => {
            setOpen(false);
          }}
        />
      ) : null}
    </View>
  );
}
