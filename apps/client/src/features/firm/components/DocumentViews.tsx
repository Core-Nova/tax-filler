import { type ComponentRef, useRef } from 'react';
import { View } from 'react-native';
import { Text } from '../../../components/ui';
import { usePlatform } from '../../../platform';
import { useColors } from '../../../providers';
import { space } from '../../../theme/tokens';
import { useFlag } from '../../flags/useFlag';
import { useBulkUpload } from '../hooks/useBulkUpload';
import { useCopy } from '../../../i18n/useCopy';
import { type Folder, folderKey, uploadTypesFor } from '../model/documents';
import {
  DOC_STATUSES,
  DOC_VIEWS,
  type DocStatus,
  type DocView,
  type PeriodCount,
} from '../model/documentStore';
import { useDropTarget } from './dragDrop';
import { Caption } from './FileParts';
import { ChipButton } from './FirmParts';

/** The ways to look at the store, and the filter on the document status. */
export function ViewSwitch({
  view,
  status,
  newCount,
  canNew,
  canSort,
  onView,
  onStatus,
}: {
  view: DocView;
  status: DocStatus | '';
  newCount: number;
  canNew: boolean;
  /** The types of documents are on: the files nobody has named yet have a view of their own (TX21). */
  canSort: boolean;
  onView: (v: DocView) => void;
  onStatus: (s: DocStatus | '') => void;
}) {
  const copyOf = useCopy();
  return (
    <View style={{ gap: space.sm }} testID="doc-views">
      <Caption text={copyOf('firm.doc.view')} />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
        {DOC_VIEWS.filter((v) => (v !== 'new' || canNew) && (v !== 'sort' || canSort)).map((v) => (
          <ChipButton
            key={v}
            testID={`doc-view-${v}`}
            label={
              v === 'new'
                ? `${copyOf('firm.doc.view.new')} (${newCount})`
                : copyOf(`firm.doc.view.${v}`)
            }
            selected={view === v}
            onPress={() => onView(v)}
          />
        ))}
      </View>
      <Caption text={copyOf('firm.doc.statusFilter')} />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
        <ChipButton
          testID="doc-status-all"
          label={copyOf('firm.pipeline.filter.all')}
          selected={status === ''}
          onPress={() => onStatus('')}
        />
        {DOC_STATUSES.map((s) => (
          <ChipButton
            key={s}
            testID={`doc-status-${s}`}
            label={copyOf(`firm.doc.docStatus.${s}`)}
            selected={status === s}
            onPress={() => onStatus(s)}
          />
        ))}
      </View>
    </View>
  );
}

/** The months with files (newest first); a month chip shows that month across the years. */
export function Periods({
  periods,
  value,
  onPick,
}: {
  periods: PeriodCount[];
  value: string;
  onPick: (period: string) => void;
}) {
  const copyOf = useCopy();
  const colors = useColors();
  if (periods.length === 0) {
    return (
      <Text variant="caption" color={colors.textSecondary} testID="periods-empty">
        {copyOf('firm.doc.noPeriods')}
      </Text>
    );
  }
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }} testID="periods">
      <ChipButton
        testID="period-all"
        label={copyOf('firm.pipeline.filter.all')}
        selected={value === ''}
        onPress={() => onPick('')}
      />
      {periods.map((p) => (
        <ChipButton
          key={p.period}
          testID={`period-${p.period}`}
          label={`${p.period} (${p.count})`}
          selected={value === p.period}
          onPress={() => onPick(p.period)}
        />
      ))}
    </View>
  );
}

/** A folder chip a file can be dropped on (web); the keyboard way is "Move to…" on the file. */
export function FolderChip({
  folder,
  selected,
  label,
  onPick,
  onDrop,
}: {
  folder: Folder;
  selected: boolean;
  label: string;
  onPick: () => void;
  onDrop: (fileId: string, folder: Folder) => void;
}) {
  const ref = useRef<ComponentRef<typeof View>>(null);
  useDropTarget(ref, (id) => onDrop(id, folder));
  return (
    <View ref={ref} testID={`folder-drop-${folderKey(folder)}`}>
      <ChipButton
        testID={`folder-${folder.year}-${folder.kind}`}
        label={label}
        selected={selected}
        onPress={onPick}
      />
    </View>
  );
}

/** Bulk upload (AF11): several files in one go to the chosen folder, each its own record, with a line per file. */
export function BulkUploadBox({
  place,
  onDone,
}: {
  place: { clientId: string; entityId: string; year: number; kind: string };
  onDone: () => void;
}) {
  const copyOf = useCopy();
  const colors = useColors();
  const platform = usePlatform();
  const bulk = useBulkUpload(onDone);
  const importOn = useFlag('firm.bank_import');
  if (!platform.files.pickFiles) return null;
  const pick = platform.files.pickFiles;
  return (
    <View style={{ gap: space.sm }} testID="bulk-box">
      <ChipButton
        testID="bulk-pick"
        label={copyOf('firm.doc.bulkPick')}
        disabled={!place.clientId || bulk.running}
        onPress={() => {
          void pick({ accept: uploadTypesFor(place.kind, importOn) }).then((files) => {
            if (files.length === 0) return;
            void bulk.run(
              {
                clientId: place.clientId,
                ...(place.entityId ? { entityId: place.entityId } : {}),
                year: place.year,
                ...(place.kind ? { kind: place.kind } : {}),
              },
              files,
            );
          });
        }}
      />
      {bulk.lines.map((line, i) => (
        <Text
          key={`${line.name}-${i}`}
          testID={`bulk-line-${i}`}
          aria-live="polite"
          color={line.state === 'failed' || line.state === 'refused' ? colors.error : undefined}
        >
          {`${line.name}: ${copyOf(`firm.doc.bulk.${line.state}`)}`}
        </Text>
      ))}
    </View>
  );
}
