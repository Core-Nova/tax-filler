import type { FileData, RecordEnvelope } from '@taxfiller/api-types';
import { type ComponentRef, useCallback, useRef, useState } from 'react';
import { View } from 'react-native';
import { Field, Text } from '../../../components/ui';
import { usePlatform } from '../../../platform';
import { useColors } from '../../../providers';
import { useFlag } from '../../flags/useFlag';
import { space } from '../../../theme/tokens';
import { useCopy } from '../../../i18n/useCopy';
import { useFirm } from '../hooks/FirmProvider';
import { confidentialOf } from '../model/confidential';
import { useLoad } from '../../../api/query/useLoad';
import {
  FILE_KINDS,
  UPLOAD_TYPES,
  sizeLabel,
  uploadProblem,
  yearChoices,
} from '../model/documents';
import {
  docStatusOf,
  isShared,
  moveBody,
  periodInput,
  retentionOf,
  revisionOf,
  versionTitle,
} from '../model/documentStore';
import { sofiaDay } from '../../../i18n/dates';
import { useDragSource } from './dragDrop';
import { Caption, ChoiceRow } from './FileParts';
import {
  ConfidentialBadge,
  ConfidentialControl,
  EvidenceAction,
  ShareReason,
} from './ConfidentialTools';
import { FindMatchesButton } from './FindMatchesButton';
import { ChipButton } from './FirmParts';
import type { ListContext } from './RecordSections';
import { SpecialDownload } from './SpecialContent';
import { StatementPanel } from './StatementPanel';

/** The line under a file in the bin or the archive: until when a rule keeps it (and that the rule is unconfirmed). */
export function RetentionLine({ record }: { record: RecordEnvelope }) {
  const copyOf = useCopy();
  const colors = useColors();
  const r = retentionOf(record);
  if (!r) return null;
  if (r.keepUntil === null) {
    return (
      <Text variant="caption" color={colors.textSecondary} testID={`retention-${record.id}`}>
        {copyOf('firm.doc.onHold')}
      </Text>
    );
  }
  return (
    <Text variant="caption" color={colors.textSecondary} testID={`retention-${record.id}`}>
      {copyOf(r.held ? 'firm.doc.keepUntil' : 'firm.doc.keptUntil', { date: r.keepUntil })}
      {r.verify ? ` ${copyOf('firm.doc.keepVerify')}` : ''}
    </Text>
  );
}

/** Web only: a handle to drag the file onto a folder (the "Move to…" panel is the way for keyboard and phone). */
function DragHandle({ id }: { id: string }) {
  const copyOf = useCopy();
  const ref = useRef<ComponentRef<typeof View>>(null);
  useDragSource(ref, id);
  return (
    <View
      ref={ref}
      accessibilityElementsHidden
      importantForAccessibility="no"
      testID={`drag-${id}`}
    >
      <Text variant="caption">{`⠿ ${copyOf('firm.doc.drag')}`}</Text>
    </View>
  );
}

function MovePanel({
  record,
  ctx,
  onClose,
}: {
  record: RecordEnvelope;
  ctx: ListContext;
  onClose: () => void;
}) {
  const copyOf = useCopy();
  const d = record.data as { year?: number; kind?: string; period?: string };
  const [kind, setKind] = useState(d.kind ?? '');
  const [year, setYear] = useState(String(d.year ?? ''));
  const [period, setPeriod] = useState(d.period ?? '');
  const parsed = periodInput(period);
  const years = yearChoices(sofiaDay(new Date()));
  if (d.year && !years.includes(d.year)) years.push(d.year);
  return (
    <View style={{ gap: space.sm }} testID={`move-${record.id}`}>
      <Caption text={copyOf('firm.doc.moveKind')} />
      <ChoiceRow
        id={`move-kind-${record.id}`}
        choices={FILE_KINDS.map((k) => ({ value: k, label: copyOf(`firm.doc.kind.${k}`) }))}
        value={kind}
        onChange={setKind}
        none={copyOf('firm.doc.kind.to_sort')}
      />
      <Caption text={copyOf('firm.doc.year')} />
      <ChoiceRow
        id={`move-year-${record.id}`}
        choices={years.map((y) => ({ value: String(y), label: String(y) }))}
        value={year}
        onChange={setYear}
      />
      <Field
        testID={`move-period-${record.id}`}
        label={copyOf('firm.doc.movePeriod')}
        value={period}
        onChangeText={setPeriod}
        autoCapitalize="none"
        {...(parsed === undefined ? { error: copyOf('firm.doc.periodInvalid') } : {})}
      />
      <View style={{ flexDirection: 'row', gap: space.sm, flexWrap: 'wrap' }}>
        <ChipButton
          testID={`move-apply-${record.id}`}
          label={copyOf('firm.doc.moveApply')}
          disabled={ctx.busy || parsed === undefined || year === ''}
          onPress={() => {
            const patch = moveBody(record, {
              year: Number(year),
              kind: kind === '' ? null : kind,
              ...(parsed !== undefined ? { period: parsed } : {}),
            });
            if (Object.keys(patch).length === 0) return onClose();
            void ctx.writes.edit(record, patch).then((ok) => ok && onClose());
          }}
        />
        <ChipButton
          testID={`move-cancel-${record.id}`}
          label={copyOf('firm.doc.cancel')}
          onPress={onClose}
        />
      </View>
    </View>
  );
}

function VersionsPanel({ record, ctx }: { record: RecordEnvelope; ctx: ListContext }) {
  const copyOf = useCopy();
  const colors = useColors();
  const platform = usePlatform();
  const { api } = useFirm();
  const [stamp, setStamp] = useState(0);
  const [note, setNote] = useState<'done' | 'failed' | 'refused' | null>(null);
  const list = useLoad(
    () => api.fileVersions(record.id),
    `${record.id}|${record.version}|${stamp}`,
  );
  const locked = record.lock != null;
  const upload = useCallback(async () => {
    const file = await platform.files.pickFile({ accept: UPLOAD_TYPES });
    if (!file) return;
    if (uploadProblem(file)) return setNote('refused');
    const ok = await ctx.calls.run(async () => {
      const ticket = await api.startFileVersion(record.id, {
        contentType: file.type,
        size: file.size,
      });
      await api.putFileBytes(ticket.upload, file.blob);
      await api.completeFileVersion(record.id, ticket.number);
    });
    setNote(ok ? 'done' : 'failed');
    setStamp((s) => s + 1);
  }, [platform, api, ctx.calls, record.id]);
  return (
    <View style={{ gap: space.sm }} testID={`versions-${record.id}`}>
      <Caption text={copyOf('firm.doc.versions')} />
      {list.state.status === 'ready'
        ? list.state.data.items.map((v) => (
            <View key={v.number} style={{ flexDirection: 'row', gap: space.sm, flexWrap: 'wrap' }}>
              <Text testID={`version-${record.id}-${v.number}`}>
                {`${versionTitle(v)} · ${sizeLabel(v.size)}${v.current ? ` · ${copyOf('firm.doc.versionCurrent')}` : ''}`}
              </Text>
              <DownloadButton record={record} version={v.number} ctx={ctx} />
            </View>
          ))
        : null}
      {list.state.status === 'error' ? (
        <Text color={colors.warning}>{copyOf('firm.partial')}</Text>
      ) : null}
      <ChipButton
        testID={`version-add-${record.id}`}
        label={copyOf('firm.doc.versionAdd')}
        disabled={ctx.busy || locked || !platform.files.available}
        onPress={() => void upload()}
      />
      {locked ? (
        <Text variant="caption" color={colors.textSecondary}>
          {copyOf('firm.doc.versionLocked')}
        </Text>
      ) : null}
      {note ? (
        <Text
          testID={`version-note-${record.id}`}
          color={note === 'done' ? colors.textSecondary : colors.error}
          accessibilityRole={note === 'done' ? undefined : 'alert'}
        >
          {copyOf(`firm.doc.version.${note}`)}
        </Text>
      ) : null}
    </View>
  );
}

/** Saves the file's bytes (or one version's) on the person's device; the service decides and records it. */
export function DownloadButton({
  record,
  version,
  ctx,
}: {
  record: RecordEnvelope;
  version?: number;
  ctx: ListContext;
}) {
  const copyOf = useCopy();
  const platform = usePlatform();
  const { api } = useFirm();
  const suffix = version === undefined ? record.id : `${record.id}-${version}`;
  // health or criminal data: the service refuses the bytes until they are asked for by name (TX21)
  if ((record.data as Partial<FileData>).special) {
    return <SpecialDownload record={record} version={version} />;
  }
  return (
    <ChipButton
      testID={`download-${suffix}`}
      label={copyOf('firm.doc.download')}
      disabled={ctx.busy || !platform.files.saveBlob}
      onPress={() => {
        void ctx.calls.run(async () => {
          const { blob, fileName } = await api.downloadFile(record.id, version);
          const name = (record.data as { name?: string }).name ?? fileName;
          await platform.files.saveBlob?.(name, blob);
        });
      }}
    />
  );
}

type OpenPanel = 'versions' | 'move' | 'statement' | null;

/** The state update that opens a panel, or closes it when it is the open one. */
function toggled(what: 'versions' | 'move' | 'statement'): (open: OpenPanel) => OpenPanel {
  return (open) => (open === what ? null : what);
}

/** What a member who may edit does with a file: move, share (off for a confidential file), mark, evidence, archive. */
function MemberTools({
  record,
  ctx,
  open,
  onToggle,
}: Readonly<{
  record: RecordEnvelope;
  ctx: ListContext;
  open: OpenPanel;
  onToggle: (what: 'versions' | 'move' | 'statement') => void;
}>) {
  const copyOf = useCopy();
  const archived = docStatusOf(record) === 'archived';
  const secret = confidentialOf(record).confidential;
  return (
    <>
      <ChipButton
        testID={`file-move-${record.id}`}
        label={copyOf('firm.doc.moveTo')}
        selected={open === 'move'}
        onPress={() => {
          onToggle('move');
        }}
      />
      <ChipButton
        testID={`file-share-${record.id}`}
        label={copyOf(isShared(record) ? 'firm.doc.unshare' : 'firm.doc.share')}
        disabled={ctx.busy || (secret && !isShared(record))}
        onPress={() => void ctx.writes.edit(record, { shared: !isShared(record) })}
      />
      <ConfidentialControl record={record} ctx={ctx} />
      <EvidenceAction record={record} ctx={ctx} />
      <ChipButton
        testID={`file-archive-${record.id}`}
        label={copyOf(archived ? 'firm.doc.unarchive' : 'firm.doc.archive')}
        disabled={ctx.busy}
        onPress={() =>
          void ctx.writes.edit(record, { docStatus: archived ? 'processed' : 'archived' })
        }
      />
      <DragHandle id={record.id} />
    </>
  );
}

/**
 * What a member can do with a file under its row (AF11): in the bin, restore (and until when a rule keeps it); else
 * download, versions, "Move to…" (and a handle to drag it on the web), share with the client or keep internal, archive,
 * and to the bin.
 */
export function FileRowTools({
  record,
  ctx,
  bin,
}: {
  record: RecordEnvelope;
  ctx: ListContext;
  bin: boolean;
}) {
  const copyOf = useCopy();
  const { api } = useFirm();
  const [open, setOpen] = useState<OpenPanel>(null);
  const importOn = useFlag('firm.bank_import');
  const matchingOn = useFlag('billing.statement_matching');
  const isStatement = (record.data as { kind?: string }).kind === 'bank_statements';
  const may = record.actions.some((a) => a.key === 'edit');
  const secret = confidentialOf(record).confidential;
  if (bin) {
    return (
      <View style={{ gap: space.sm }}>
        <ConfidentialBadge record={record} />
        <RetentionLine record={record} />
        {record.actions.some((a) => a.key === 'restore') ? (
          <ChipButton
            testID={`file-restore-${record.id}`}
            label={copyOf('firm.doc.restore')}
            disabled={ctx.busy}
            onPress={() => void ctx.calls.run(() => api.restoreFile(record.id, record.version))}
          />
        ) : null}
      </View>
    );
  }
  return (
    <View style={{ gap: space.sm }}>
      <ConfidentialBadge record={record} />
      <RetentionLine record={record} />
      <View style={{ flexDirection: 'row', gap: space.sm, flexWrap: 'wrap', alignItems: 'center' }}>
        <DownloadButton record={record} ctx={ctx} />
        {importOn && isStatement ? (
          <ChipButton
            testID={`file-statement-${record.id}`}
            label={copyOf('firm.bridge.statement')}
            selected={open === 'statement'}
            onPress={() => setOpen(toggled('statement'))}
          />
        ) : null}
        {matchingOn && isStatement ? <FindMatchesButton fileId={record.id} /> : null}
        <ChipButton
          testID={`file-versions-${record.id}`}
          label={`${copyOf('firm.doc.versions')} (${revisionOf(record)})`}
          selected={open === 'versions'}
          onPress={() => setOpen(toggled('versions'))}
        />
        {may ? (
          <MemberTools
            record={record}
            ctx={ctx}
            open={open}
            onToggle={(what) => {
              setOpen(toggled(what));
            }}
          />
        ) : null}
      </View>
      {may && secret ? <ShareReason record={record} /> : null}
      {open === 'versions' ? <VersionsPanel record={record} ctx={ctx} /> : null}
      {open === 'statement' ? <StatementPanel fileId={record.id} /> : null}
      {open === 'move' ? (
        <MovePanel record={record} ctx={ctx} onClose={() => setOpen(null)} />
      ) : null}
    </View>
  );
}
