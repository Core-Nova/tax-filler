import type { RecordEnvelope } from '@taxfiller/api-types';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { Text } from '../../../components/ui';
import { usePlatform } from '../../../platform';
import { useColors } from '../../../providers';
import { space } from '../../../theme/tokens';
import { useCopy } from '../hooks/useCopy';
import { useDirectory } from '../hooks/useDirectory';
import { useFileUpload } from '../hooks/useFileUpload';
import { useLoad } from '../hooks/useLoad';
import { itemsOfLoad, useRecords } from '../hooks/useRecordCalls';
import { useFirm } from '../hooks/FirmProvider';
import { isoDay } from '../model/dates';
import {
  FILE_KINDS,
  UPLOAD_TYPES,
  type Folder,
  fileRow,
  folderKey,
  foldersOf,
  sizeLabel,
  yearChoices,
} from '../model/documents';
import { titleOf } from '../model/rows';
import { Caption, ChoiceRow, Section } from './FileParts';
import { ChipButton, FirmFrame } from './FirmParts';
import { RecordList, type RowInfo } from './RecordSections';

function Folders({
  folders,
  value,
  onPick,
}: {
  folders: Folder[];
  value: string;
  onPick: (f: Folder | null) => void;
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
        <ChipButton
          key={folderKey(f)}
          testID={`folder-${f.year}-${f.kind}`}
          label={`${f.year} · ${copyOf(`firm.doc.kind.${f.kind}`)} (${f.count})`}
          selected={value === folderKey(f)}
          onPress={() => onPick(f)}
        />
      ))}
    </View>
  );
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
  const { state } = upload;
  return (
    <View style={{ gap: space.sm }} testID="upload-box">
      <Caption text={copyOf('firm.doc.upload')} />
      <ChipButton
        testID="upload-pick"
        label={copyOf('firm.doc.pick')}
        disabled={!clientId || !platform.files.available || state.kind === 'working'}
        onPress={() => {
          void platform.files.pickFile({ accept: UPLOAD_TYPES }).then((file) => {
            if (file)
              void upload.run(
                { clientId, ...(entityId ? { entityId } : {}), year, ...(kind ? { kind } : {}) },
                file,
              );
          });
        }}
      />
      {!clientId ? (
        <Text variant="caption" color={colors.textSecondary}>
          {copyOf('firm.doc.pickClientFirst')}
        </Text>
      ) : null}
      {state.kind === 'working' ? (
        <Text testID="upload-working">{copyOf('firm.doc.working', { name: state.name })}</Text>
      ) : null}
      {state.kind === 'done' ? (
        <Text testID="upload-done">{copyOf('firm.doc.done', { name: state.name })}</Text>
      ) : null}
      {state.kind === 'refused' ? (
        <Text testID="upload-refused" color={colors.error} accessibilityRole="alert">
          {copyOf(`firm.doc.refused.${state.reason}`)}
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
  folderList,
  foldersFailed,
  bin,
  onClient,
  onEntity,
  onYear,
  onFolder,
  onBin,
}: {
  clients: { id: string; name: string }[];
  entities: RecordEnvelope[];
  years: number[];
  year: number;
  clientId: string;
  entityId: string;
  folder: Folder | null;
  folderList: Folder[];
  foldersFailed: boolean;
  bin: boolean;
  onClient: (id: string) => void;
  onEntity: (id: string) => void;
  onYear: (year: number) => void;
  onFolder: (folder: Folder | null) => void;
  onBin: () => void;
}) {
  const copyOf = useCopy();
  const colors = useColors();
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
      <Caption text={copyOf('firm.doc.folders')} />
      {foldersFailed ? (
        <Text color={colors.warning}>{copyOf('firm.partial')}</Text>
      ) : folderList.length === 0 ? (
        <Text variant="caption" color={colors.textSecondary} testID="folders-empty">
          {copyOf('firm.doc.noFolders')}
        </Text>
      ) : (
        <Folders folders={folderList} value={folder ? folderKey(folder) : ''} onPick={onFolder} />
      )}
      <ChipButton
        testID="doc-bin"
        label={bin ? copyOf('firm.doc.binHide') : copyOf('firm.doc.binShow')}
        selected={bin}
        onPress={onBin}
      />
    </Section>
  );
}

/** Documents by client, company and year, with folders per kind, upload and the bin (AF11). */
export function DocumentsScreen({ onOpen }: { onOpen: (type: string, id: string) => void }) {
  const copyOf = useCopy();
  const colors = useColors();
  const { api } = useFirm();
  const directory = useDirectory();
  const today = isoDay(new Date());
  const years = yearChoices(today);
  const [clientId, setClientId] = useState('');
  const [entityId, setEntityId] = useState('');
  const [year, setYear] = useState(years[0] ?? Number(today.slice(0, 4)));
  const [folder, setFolder] = useState<Folder | null>(null);
  const [bin, setBin] = useState(false);
  const [stamp, setStamp] = useState(0);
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
      }),
    `${clientId}|${entityId}|${stamp}`,
  );
  const folderList = folders.state.status === 'ready' ? foldersOf(folders.state.data) : [];
  const unsorted = folder?.kind === 'to_sort';
  const params = {
    limit: 100,
    ...(clientId ? { client: clientId } : {}),
    ...(entityId ? { entity: entityId } : {}),
    year: folder?.year ?? year,
    ...(folder && !unsorted ? { kind: folder.kind } : {}),
    ...(unsorted ? { status: 'to_sort' } : {}),
    ...(bin ? { deleted: true } : {}),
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
          folderList={folderList}
          foldersFailed={folders.state.status === 'error'}
          bin={bin}
          onClient={(v) => {
            setClientId(v);
            setEntityId('');
            setFolder(null);
          }}
          onEntity={(v) => {
            setEntityId(v);
            setFolder(null);
          }}
          onYear={(v) => {
            setYear(v);
            setFolder(null);
          }}
          onFolder={setFolder}
          onBin={() => setBin((b) => !b)}
        />
        <RecordList
          id="files"
          title={bin ? copyOf('firm.doc.bin') : copyOf('firm.doc.files')}
          note={bin ? copyOf('firm.doc.binNote') : copyOf('firm.doc.filesNote')}
          type="files"
          params={params}
          paramsKey={JSON.stringify(params) + stamp}
          describe={(record) => describeFile(record, copyOf)}
          onOpen={bin ? undefined : onOpen}
          empty={copyOf('firm.doc.empty')}
          rowExtra={(record, ctx) =>
            !bin && !fileRow(record).inBin && record.status.key !== 'booked' ? (
              <ChipButton
                testID={`file-bin-${record.id}`}
                label={copyOf('firm.doc.toBin')}
                disabled={ctx.busy}
                onPress={() => void ctx.writes.remove(record)}
              />
            ) : null
          }
          form={(ctx) =>
            bin ? null : (
              <UploadBox
                clientId={clientId}
                entityId={entityId}
                year={folder?.year ?? year}
                kind={folder && !unsorted ? folder.kind : ''}
                onDone={() => {
                  ctx.reload();
                  setStamp((s) => s + 1);
                }}
              />
            )
          }
        />
        <Text variant="caption" color={colors.textSecondary}>
          {copyOf('firm.doc.kinds', {
            kinds: FILE_KINDS.map((k) => copyOf(`firm.doc.kind.${k}`)).join(', '),
          })}
        </Text>
      </ScrollView>
    </FirmFrame>
  );
}
