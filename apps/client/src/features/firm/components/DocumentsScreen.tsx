import { shrinkForUpload } from '../../../documents/downscale';
import type { RecordEnvelope } from '@taxfiller/api-types';
import { type ComponentProps, type ReactNode, useCallback, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { DangerAction } from '../../../components/ConfirmDialog';
import { Text } from '../../../components/ui';
import { Announcement } from '../../../components/announcer';
import { type Files, type PickedFile, usePlatform } from '../../../platform';
import { useColors } from '../../../providers';
import { useFlag } from '../../flags/useFlag';
import { space } from '../../../theme/tokens';
import { useCopy } from '../../../i18n/useCopy';
import { useDirectory } from '../hooks/useDirectory';
import { useFileUpload } from '../hooks/useFileUpload';
import { useLoad } from '../../../api/query/useLoad';
import { itemsOfLoad, useRecords } from '../hooks/useRecordCalls';
import { useFirm } from '../hooks/FirmProvider';
import { sofiaDay } from '../../../i18n/dates';
import {
  FILE_KINDS,
  type Folder,
  fileRow,
  folderKey,
  foldersOf,
  sizeLabel,
  takesStatements,
  uploadTypesFor,
  yearChoices,
} from '../model/documents';
import {
  type DocStatus,
  type DocView,
  docStatusOf,
  dropTarget,
  moveBody,
  isNewFile,
  newCountOf,
  periodsOf,
} from '../model/documentStore';
import { titleOf } from '../model/rows';
import { Caption, ChoiceRow, Section } from './FileParts';
import { BulkUploadBox, FolderChip, Periods, ViewSwitch } from './DocumentViews';
import { confidentialProblemKey } from '../model/confidential';
import { FileRowTools } from './FileRowTools';
import { FileTypeLine, FileTypePicker, FileTypesBar } from './FileTypeTools';
import { bookOf } from '../../documentTypes';
import { type FileTypes, useFileTypes } from '../hooks/useFileTypes';
import { inGroup } from '../model/fileTypes';
import { ChipButton, FirmFrame } from './FirmParts';
import { type ListContext, RecordList, type RowInfo } from './RecordSections';

function Folders({
  folders,
  value,
  onPick,
  onDrop,
}: {
  folders: Folder[];
  value: string;
  onPick: (f: Folder | null) => void;
  onDrop: (fileId: string, folder: Folder) => void;
}) {
  const copyOf = useCopy();
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }} testID="folders">
      <ChipButton
        testID="folder-all"
        label={copyOf('firm.pipeline.filter.all')}
        selected={value === ''}
        onPress={() => onPick(null)}
      />
      {folders.map((f) => (
        <FolderChip
          key={folderKey(f)}
          folder={f}
          label={`${f.year} · ${copyOf(`firm.doc.kind.${f.kind}`)} (${f.count})`}
          selected={value === folderKey(f)}
          onPick={() => onPick(f)}
          onDrop={onDrop}
        />
      ))}
    </View>
  );
}

/** Shrinks a picked picture (PDFs stay as they are) and files it; a cancelled picker does nothing. */
async function fileThePick(
  pick: Promise<PickedFile | null>,
  files: Files,
  run: (file: PickedFile) => Promise<unknown>,
): Promise<void> {
  const file = await pick;
  if (file) await run(await shrinkForUpload(file, files));
}

function UploadBox({
  clientId,
  entityId,
  year,
  kind,
  onDone,
}: {
  clientId: string;
  entityId: string;
  year: number;
  kind: string;
  onDone: () => void;
}) {
  const copyOf = useCopy();
  const colors = useColors();
  const platform = usePlatform();
  const upload = useFileUpload(onDone);
  const importOn = useFlag('firm.bank_import');
  const { state } = upload;
  const busy = !clientId || state.kind === 'working';
  const target = { clientId, ...(entityId ? { entityId } : {}), year, ...(kind ? { kind } : {}) };
  return (
    <View style={{ gap: space.sm }} testID="upload-box">
      <Caption text={copyOf('firm.doc.upload')} />
      <ChipButton
        testID="upload-pick"
        label={copyOf('firm.doc.pick')}
        disabled={busy || !platform.files.available}
        onPress={() => {
          const pick = platform.files.pickFile({ accept: uploadTypesFor(kind, importOn) });
          void fileThePick(pick, platform.files, (file) => upload.run(target, file));
        }}
      />
      {platform.camera.available ? (
        <ChipButton
          testID="upload-photo"
          label={copyOf('firm.doc.photo')}
          disabled={busy}
          onPress={() => {
            const pick = platform.camera.capturePhoto();
            void fileThePick(pick, platform.files, (file) => upload.run(target, file));
          }}
        />
      ) : null}
      {takesStatements(kind, importOn) ? (
        <Text variant="caption" color={colors.textSecondary} testID="upload-bank-hint">
          {copyOf('firm.doc.pickBank')}
        </Text>
      ) : null}
      {!clientId ? (
        <Text variant="caption" color={colors.textSecondary}>
          {copyOf('firm.doc.pickClientFirst')}
        </Text>
      ) : null}
      {state.kind === 'working' ? (
        <Text testID="upload-working">{copyOf('firm.doc.working', { name: state.name })}</Text>
      ) : null}
      {state.kind === 'done' ? (
        <>
          <Text testID="upload-done">{copyOf('firm.doc.done', { name: state.name })}</Text>
          <Announcement message={copyOf('firm.doc.done', { name: state.name })} />
        </>
      ) : null}
      {state.kind === 'refused' ? (
        <Text testID="upload-refused" color={colors.error} accessibilityRole="alert">
          {copyOf(`firm.doc.refused.${state.reason}${state.statements ? '.bank' : ''}`)}
        </Text>
      ) : null}
      {state.kind === 'failed' ? (
        <Text testID="upload-failed" color={colors.error} accessibilityRole="alert">
          {copyOf(state.code === 'unreadable_file' ? 'firm.doc.unreadable' : 'firm.doc.failed')}
        </Text>
      ) : null}
    </View>
  );
}

function describeFile(
  record: Parameters<typeof fileRow>[0],
  copyOf: ReturnType<typeof useCopy>,
): RowInfo {
  const row = fileRow(record);
  const bits = [
    copyOf(`firm.doc.kind.${row.kind}`),
    row.year ? String(row.year) : '',
    row.period ?? '',
    sizeLabel(row.size),
    row.statusLabel,
    row.shared ? copyOf('firm.doc.shared') : '',
    isNewFile(record) ? copyOf('firm.doc.newBadge') : '',
    docStatusOf(record) === 'archived' ? copyOf('firm.doc.docStatus.archived') : '',
  ];
  return {
    title: row.name,
    lines: [bits.filter(Boolean).join(' · ')],
    warn: row.failure ? copyOf('firm.doc.rejected', { reason: row.failure }) : undefined,
    severe: true,
  };
}

/** The choice of client, company or person, year and folder, and the switch to the bin. */
function Where({
  clients,
  entities,
  years,
  year,
  clientId,
  entityId,
  folder,
  browse,
  bin,
  onClient,
  onEntity,
  onYear,
  onBin,
}: {
  clients: { id: string; name: string }[];
  entities: RecordEnvelope[];
  years: number[];
  year: number;
  clientId: string;
  entityId: string;
  folder: Folder | null;
  /** The folders, months or "new" of the chosen view. */
  browse: ReactNode;
  bin: boolean;
  onClient: (id: string) => void;
  onEntity: (id: string) => void;
  onYear: (year: number) => void;
  onBin: () => void;
}) {
  const copyOf = useCopy();
  return (
    <Section id="doc-where" title={copyOf('firm.doc.where')} note={copyOf('firm.doc.whereNote')}>
      <Caption text={copyOf('firm.doc.client')} />
      <ChoiceRow
        id="doc-client"
        choices={clients.map((c) => ({ value: c.id, label: c.name }))}
        value={clientId}
        onChange={onClient}
        none={copyOf('firm.pipeline.filter.all')}
      />
      {clientId ? (
        <>
          <Caption text={copyOf('firm.doc.entity')} />
          <ChoiceRow
            id="doc-entity"
            choices={entities.map((e) => ({
              value: e.id,
              label: titleOf(e),
            }))}
            value={entityId}
            onChange={onEntity}
            none={copyOf('firm.file.allEntities')}
          />
        </>
      ) : null}
      <Caption text={copyOf('firm.doc.year')} />
      <ChoiceRow
        id="doc-year"
        choices={years.map((y) => ({ value: String(y), label: String(y) }))}
        value={String(folder?.year ?? year)}
        onChange={(v) => onYear(Number(v))}
      />
      {browse}
      <ChipButton
        testID="doc-bin"
        label={bin ? copyOf('firm.doc.binHide') : copyOf('firm.doc.binShow')}
        selected={bin}
        onPress={onBin}
      />
    </Section>
  );
}

/** The folders, months or "new" of the chosen view, and the line that says which. */
function Browse({
  view,
  folderList,
  failed,
  folder,
  periods,
  period,
  newCount,
  hasClient,
  onFolder,
  onPeriod,
  onDrop,
  onSeen,
}: {
  view: DocView;
  folderList: Folder[];
  failed: boolean;
  folder: Folder | null;
  periods: ReturnType<typeof periodsOf>;
  period: string;
  newCount: number;
  hasClient: boolean;
  onFolder: (f: Folder | null) => void;
  onPeriod: (p: string) => void;
  onDrop: (fileId: string, folder: Folder) => void;
  onSeen: () => void;
}) {
  const copyOf = useCopy();
  const colors = useColors();
  if (failed) return <Text color={colors.warning}>{copyOf('firm.partial')}</Text>;
  if (view === 'periods') return <Periods periods={periods} value={period} onPick={onPeriod} />;
  if (view === 'sort') {
    const waiting = folderList.filter((f) => f.kind === 'to_sort');
    const count = waiting.reduce((sum, f) => sum + f.count, 0);
    return (
      <Text testID="sort-count">{copyOf('firm.doctype.sortNote', { count: String(count) })}</Text>
    );
  }
  if (view === 'new') {
    return (
      <View style={{ gap: space.sm }} testID="new-bar">
        <Text testID="new-count">{copyOf('firm.doc.newCount', { count: String(newCount) })}</Text>
        <ChipButton
          testID="mark-seen"
          label={copyOf('firm.doc.markSeen')}
          disabled={!hasClient || newCount === 0}
          onPress={onSeen}
        />
      </View>
    );
  }
  if (folderList.length === 0) {
    return (
      <Text variant="caption" color={colors.textSecondary} testID="folders-empty">
        {copyOf('firm.doc.noFolders')}
      </Text>
    );
  }
  return (
    <>
      <Caption text={copyOf('firm.doc.folders')} />
      <Folders
        folders={folderList}
        value={folder ? folderKey(folder) : ''}
        onPick={onFolder}
        onDrop={onDrop}
      />
    </>
  );
}

/** The list parameters of a view: a folder (year, kind), a month, or what is new since the last visit. */
function paramsOf(
  v: { view: DocView; clientId: string; entityId: string; year: number; period: string },
  folder: Folder | null,
  status: DocStatus | '',
  bin: boolean,
) {
  const unsorted = folder?.kind === 'to_sort';
  return {
    limit: 100,
    ...(v.clientId ? { client: v.clientId } : {}),
    ...(v.entityId ? { entity: v.entityId } : {}),
    ...(v.view === 'folders' ? { year: folder?.year ?? v.year } : {}),
    ...(v.view === 'folders' && folder && !unsorted ? { kind: folder.kind } : {}),
    ...((v.view === 'folders' && unsorted) || v.view === 'sort' ? { status: 'to_sort' } : {}),
    ...(v.view === 'periods' && v.period ? { period: v.period } : {}),
    ...(v.view === 'new' ? { new: true } : {}),
    ...(status ? { docStatus: status } : {}),
    ...(bin ? { deleted: true } : {}),
  };
}

type BrowseAreaProps = {
  view: DocView;
  status: DocStatus | '';
  newCount: number;
  periods: ComponentProps<typeof Browse>['periods'];
  folderList: ComponentProps<typeof Browse>['folderList'];
  failed: boolean;
  folder: Folder | null;
  period: string;
  hasClient: boolean;
  canSort: boolean;
  dropFailed: boolean;
  onView: (v: DocView) => void;
  onStatus: (s: DocStatus | '') => void;
  onFolder: (f: Folder | null) => void;
  onPeriod: (p: string) => void;
  onDrop: (fileId: string, target: Folder) => void;
  onSeen: () => void;
};

/** The view switch, the folders, months or new files, and the notice of a failed drop. */
function BrowseArea(p: BrowseAreaProps) {
  const copyOf = useCopy();
  const colors = useColors();
  return (
    <>
      <ViewSwitch
        view={p.view}
        status={p.status}
        newCount={p.newCount}
        canNew={p.hasClient}
        canSort={p.canSort}
        onView={p.onView}
        onStatus={p.onStatus}
      />
      <Browse
        view={p.view}
        folderList={p.folderList}
        failed={p.failed}
        folder={p.folder}
        periods={p.periods}
        period={p.period}
        newCount={p.newCount}
        hasClient={p.hasClient}
        onFolder={p.onFolder}
        onPeriod={p.onPeriod}
        onDrop={p.onDrop}
        onSeen={p.onSeen}
      />
      {p.dropFailed ? (
        <Text color={colors.error} accessibilityRole="alert" testID="drop-failed">
          {copyOf('firm.doc.dropFailed')}
        </Text>
      ) : null}
    </>
  );
}

/** Under a file's row: the tools of the file and, outside the bin, the way to the bin. */
function FileRowExtra({
  record,
  ctx,
  bin,
  files,
}: {
  record: RecordEnvelope;
  ctx: ListContext;
  bin: boolean;
  files: FileTypes;
}) {
  const copyOf = useCopy();
  return (
    <View style={{ gap: space.sm }}>
      {bin || fileRow(record).inBin ? null : <FileTypeLine record={record} files={files} />}
      <FileRowTools record={record} ctx={ctx} bin={bin || fileRow(record).inBin} />
      {!bin && !fileRow(record).inBin && record.status.key !== 'booked' ? (
        <DangerAction
          compact
          testID={`file-bin-${record.id}`}
          label={copyOf('firm.doc.toBin')}
          disabled={ctx.busy}
          onConfirm={() => void ctx.writes.remove(record)}
        />
      ) : null}
    </View>
  );
}

/** The one-file and the several-files upload boxes of the current place. */
function UploadForms({
  clientId,
  entityId,
  place,
  onDone,
}: {
  clientId: string;
  entityId: string;
  place: ComponentProps<typeof BulkUploadBox>['place'];
  onDone: () => void;
}) {
  return (
    <View style={{ gap: space.md }}>
      <UploadBox
        clientId={clientId}
        entityId={entityId}
        year={place.year}
        kind={place.kind}
        onDone={onDone}
      />
      <BulkUploadBox place={place} onDone={onDone} />
    </View>
  );
}

/** Marking a client's files as seen, and moving a file dropped on a folder chip to that year and kind. */
function useFolderActions(clientId: string, entityId: string, refresh: () => void) {
  const { api } = useFirm();
  const [dropFailed, setDropFailed] = useState(false);
  const markSeen = useCallback(() => {
    if (!clientId) return Promise.resolve();
    return api.markFilesVisited(clientId, entityId || undefined).then(refresh, () => undefined);
  }, [api, clientId, entityId, refresh]);
  // the service refuses a locked file
  const drop = useCallback(
    (fileId: string, target: Folder) => {
      setDropFailed(false);
      api
        .get('files', fileId)
        .then((file) => api.edit('files', fileId, moveBody(file, dropTarget(target)), file.version))
        .then(refresh, () => setDropFailed(true));
    },
    [api, refresh],
  );
  return { drop, dropFailed, markSeen };
}

/** The company choices of the client and the folders read for the filters. */
function useFolderOverview(
  clientId: string,
  entityId: string,
  status: DocStatus | '',
  stamp: number,
) {
  const { api } = useFirm();
  const entities = useRecords(
    'entities',
    { limit: 100, ...(clientId ? { client: clientId } : {}) },
    clientId,
  );
  const folders = useLoad(
    () =>
      api.list('files', {
        limit: 1,
        ...(clientId ? { client: clientId } : {}),
        ...(entityId ? { entity: entityId } : {}),
        ...(status ? { docStatus: status } : {}),
      }),
    `${clientId}|${entityId}|${status}|${stamp}`,
  );
  const ready = folders.state.status === 'ready' ? folders.state.data : null;
  const folderList = ready ? foldersOf(ready) : [];
  return { entities, folders, ready, folderList };
}

/** The files of the chosen place with their types and tools, and the upload boxes under them. */
function FileList({
  bin,
  params,
  stamp,
  place,
  files,
  onOpen,
  onUploaded,
}: Readonly<{
  bin: boolean;
  params: ReturnType<typeof paramsOf>;
  stamp: number;
  place: ComponentProps<typeof BulkUploadBox>['place'];
  files: FileTypes;
  onOpen: DocumentsScreenProps['onOpen'];
  onUploaded: () => void;
}>) {
  const copyOf = useCopy();
  const group = bin ? '' : files.group;
  return (
    <RecordList
      id="files"
      title={copyOf(bin ? 'firm.doc.bin' : 'firm.doc.files')}
      note={copyOf(bin ? 'firm.doc.binNote' : 'firm.doc.filesNote')}
      type="files"
      params={params}
      paramsKey={`${JSON.stringify(params)}${String(stamp)}`}
      describe={(record) => describeFile(record, copyOf)}
      keyOf={confidentialProblemKey}
      onOpen={bin ? undefined : onOpen}
      empty={copyOf('firm.doc.empty')}
      head={(all) => (bin ? null : <FileTypesBar files={files} records={all} />)}
      arrange={(items) => inGroup(items, bookOf(files.types), group)}
      rowExtra={(record, ctx) => <FileRowExtra record={record} ctx={ctx} bin={bin} files={files} />}
      form={(ctx) =>
        bin ? null : (
          <UploadForms
            clientId={place.clientId}
            entityId={place.entityId}
            place={place}
            onDone={() => {
              ctx.reload();
              onUploaded();
            }}
          />
        )
      }
    />
  );
}

interface DocumentsScreenProps {
  onOpen: (type: string, id: string) => void;
  /** The client (and company) the screen opens on, from `?client=` and `?entity=` (a client page's Documents tab). */
  initial?: { clientId: string; entityId: string };
}

/**
 * Documents by client, company and year, with folders per kind, by month and new since my last visit, upload (one or
 * several), download, versions, re-filing (drag on the web, "Move to…" everywhere), restore from the bin (AF11).
 */
export function DocumentsScreen({ onOpen, initial }: Readonly<DocumentsScreenProps>) {
  const copyOf = useCopy();
  const colors = useColors();
  const directory = useDirectory();
  const years = yearChoices(sofiaDay(new Date()));
  const [clientId, setClientId] = useState(initial?.clientId ?? '');
  const [entityId, setEntityId] = useState(initial?.entityId ?? '');
  const [year, setYear] = useState(years[0] ?? new Date().getFullYear());
  const [folder, setFolder] = useState<Folder | null>(null);
  const [view, setView] = useState<DocView>('folders');
  const [period, setPeriod] = useState('');
  const [status, setStatus] = useState<DocStatus | ''>('');
  const [bin, setBin] = useState(false);
  const [stamp, setStamp] = useState(0);
  const { entities, folders, ready, folderList } = useFolderOverview(
    clientId,
    entityId,
    status,
    stamp,
  );
  const params = paramsOf({ view, clientId, entityId, year, period }, folder, status, bin);
  const refresh = useCallback(() => setStamp((s) => s + 1), []);
  const { drop, dropFailed, markSeen } = useFolderActions(clientId, entityId, refresh);
  const fileTypes = useFileTypes(refresh);
  const place = {
    clientId,
    entityId,
    year: folder?.year ?? year,
    kind: folder && folder.kind !== 'to_sort' ? folder.kind : '',
  };
  return (
    <FirmFrame title={copyOf('firm.doc.title')}>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ gap: space.md, paddingBottom: space.xl }}
      >
        <Where
          clients={directory.clients}
          entities={itemsOfLoad(entities.state)}
          years={years}
          year={year}
          clientId={clientId}
          entityId={entityId}
          folder={folder}
          browse={
            <BrowseArea
              view={view}
              status={status}
              newCount={ready ? newCountOf(ready) : 0}
              periods={ready ? periodsOf(ready) : []}
              folderList={folderList}
              failed={folders.state.status === 'error'}
              folder={folder}
              period={period}
              hasClient={Boolean(clientId)}
              canSort={fileTypes.types.status !== 'off'}
              dropFailed={dropFailed}
              onView={(v) => {
                setView(v);
                setFolder(null);
                setBin(false);
              }}
              onStatus={setStatus}
              onFolder={setFolder}
              onPeriod={setPeriod}
              onDrop={drop}
              onSeen={() => void markSeen()}
            />
          }
          bin={bin}
          onClient={(v) => {
            if (clientId && clientId !== v) void markSeen(); // leaving a client: what is there now was seen
            setClientId(v);
            setEntityId('');
            setFolder(null);
            if (!v && view === 'new') setView('folders');
          }}
          onEntity={(v) => {
            setEntityId(v);
            setFolder(null);
          }}
          onYear={(v) => {
            setYear(v);
            setFolder(null);
          }}
          onBin={() => setBin((b) => !b)}
        />
        <FileList
          bin={bin}
          params={params}
          stamp={stamp}
          place={place}
          files={fileTypes}
          onOpen={onOpen}
          onUploaded={refresh}
        />
        <FileTypePicker files={fileTypes} />
        <Text variant="caption" color={colors.textSecondary}>
          {copyOf('firm.doc.kinds', {
            kinds: FILE_KINDS.map((k) => copyOf(`firm.doc.kind.${k}`)).join(', '),
          })}
        </Text>
      </ScrollView>
    </FirmFrame>
  );
}
