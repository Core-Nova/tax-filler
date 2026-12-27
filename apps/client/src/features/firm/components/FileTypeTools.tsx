import type { RecordEnvelope } from '@taxfiller/api-types';
import { View } from 'react-native';
import { Announcement } from '../../../components/announcer';
import { Text } from '../../../components/ui';
import { useCopy } from '../../../i18n/useCopy';
import { localText } from '../../../interview/logic';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import { SpecialMark, TypeSheet, bookOf } from '../../documentTypes';
import type { FileTypes } from '../hooks/useFileTypes';
import { type FileType, fileTypeOf, groupsInList } from '../model/fileTypes';
import { Caption, ChoiceRow } from './FileParts';
import { ChipButton } from './FirmParts';
import { SpecialValues } from './SpecialContent';
import { TypeFacts, feedsLine } from './TypeFacts';

const nameOf = (record: RecordEnvelope) => (record.data as { name?: string }).name ?? '';

/** "Type: Invoice", or what the rules took it for and how sure they were. */
function useTypeWords(file: FileType): string {
  const copyOf = useCopy();
  const { lang } = useI18n();
  if (!file.type) {
    return copyOf(file.chosen || file.guess ? 'firm.doctype.unnamed' : 'firm.doctype.none');
  }
  const title = localText(file.type.title, lang);
  if (file.chosen) return copyOf('firm.doctype.type', { title });
  const sure = file.guess?.confidence;
  return sure === undefined
    ? copyOf('firm.doctype.guess', { title })
    : copyOf('firm.doctype.guessSure', { title, percent: String(Math.round(sure * 100)) });
}

/** While several files are being chosen: takes one in or leaves it out. */
function PickChip({ id, name, files }: Readonly<{ id: string; name: string; files: FileTypes }>) {
  const copyOf = useCopy();
  const picked = files.selected.has(id);
  const words = picked ? 'firm.doctype.picked' : 'firm.doctype.pick';
  return (
    <ChipButton
      testID={`file-pick-${id}`}
      label={copyOf(words)}
      accessibilityLabel={copyOf(`${words}Label`, { name })}
      selected={picked}
      onPress={() => {
        files.toggle(id);
      }}
    />
  );
}

/** Under a file: what it is, which service uses it, the mark of a paper with special data, and the way to set the type. */
export function FileTypeLine({
  record,
  files,
}: Readonly<{ record: RecordEnvelope; files: FileTypes }>) {
  const copyOf = useCopy();
  const colors = useColors();
  const file = fileTypeOf(record, bookOf(files.types));
  const words = useTypeWords(file);
  const name = nameOf(record);
  const may = record.actions.some((a) => a.key === 'edit');
  const press = file.chosen ? 'change' : 'choose';
  if (files.types.status === 'off' && !file.special) return null;
  return (
    <View style={{ gap: space.xs }} testID={`file-type-${record.id}`}>
      {files.types.status === 'off' ? null : (
        <Text testID={`file-type-words-${record.id}`}>{words}</Text>
      )}
      {file.type ? (
        <Text variant="caption" color={colors.textSecondary}>
          {feedsLine(file.type, copyOf)}
        </Text>
      ) : null}
      {file.special ? (
        <>
          <SpecialMark testID={`file-special-${record.id}`} />
          <SpecialValues record={record} />
        </>
      ) : null}
      {may && files.types.status !== 'off' ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
          {files.selecting ? (
            <PickChip id={record.id} name={name} files={files} />
          ) : (
            <ChipButton
              testID={`file-set-type-${record.id}`}
              label={copyOf(`firm.doctype.${press}`)}
              accessibilityLabel={copyOf(`firm.doctype.${press}Label`, { name })}
              onPress={() => {
                files.pickFor([record]);
              }}
            />
          )}
        </View>
      ) : null}
    </View>
  );
}

/** What the last press set, and the files that kept their type. */
function OutcomeLine({ files }: Readonly<{ files: FileTypes }>) {
  const copyOf = useCopy();
  const colors = useColors();
  const { outcome } = files;
  if (!outcome) return null;
  const done = copyOf('firm.doctype.done', { count: String(outcome.done) });
  return (
    <View style={{ gap: space.xs }}>
      {outcome.done > 0 ? (
        <>
          <Text testID="types-done">{done}</Text>
          <Announcement message={done} />
        </>
      ) : null}
      {outcome.failed.length > 0 ? (
        <Text testID="types-failed" color={colors.error} accessibilityRole="alert">
          {copyOf('firm.doctype.failed', { names: outcome.failed.join(', ') })}
        </Text>
      ) : null}
    </View>
  );
}

/** The files chosen so far and the one press that sets their type. */
function SelectionBar({
  files,
  records,
}: Readonly<{ files: FileTypes; records: RecordEnvelope[] }>) {
  const copyOf = useCopy();
  const chosen = records.filter((r) => files.selected.has(r.id));
  const editable = records.filter((r) => r.actions.some((a) => a.key === 'edit'));
  if (!files.selecting) {
    if (editable.length < 2) return null;
    return (
      <View style={{ flexDirection: 'row' }}>
        <ChipButton
          testID="types-many"
          label={copyOf('firm.doctype.many')}
          onPress={files.startSelecting}
        />
      </View>
    );
  }
  return (
    <View style={{ gap: space.sm }} testID="types-selection">
      <Text aria-live="polite">
        {copyOf('firm.doctype.manyCount', { count: String(chosen.length) })}
      </Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
        <ChipButton
          testID="types-all"
          label={copyOf('firm.doctype.manyAll')}
          onPress={() => {
            files.selectAll(editable.map((r) => r.id));
          }}
        />
        <ChipButton
          testID="types-set"
          label={copyOf('firm.doctype.manySet')}
          disabled={chosen.length === 0}
          onPress={() => {
            files.pickFor(chosen);
          }}
        />
        <ChipButton
          testID="types-stop"
          label={copyOf('firm.doctype.manyStop')}
          onPress={files.stopSelecting}
        />
      </View>
    </View>
  );
}

/** Above the files: the groups of types in the list, choosing several files, and what the last press did. */
export function FileTypesBar({
  files,
  records,
}: Readonly<{ files: FileTypes; records: RecordEnvelope[] }>) {
  const copyOf = useCopy();
  const { lang } = useI18n();
  const book = bookOf(files.types);
  if (!book) return null;
  const groups = groupsInList(records, book);
  return (
    <View style={{ gap: space.md }} testID="types-bar">
      {groups.length > 1 || files.group ? (
        <View style={{ gap: space.sm }}>
          <Caption text={copyOf('firm.doctype.group')} />
          <ChoiceRow
            id="type-group-filter"
            choices={groups.map(({ group, count }) => ({
              value: group.key,
              label: `${localText(group.title, lang)} (${String(count)})`,
            }))}
            value={files.group}
            onChange={files.setGroup}
            none={copyOf('firm.doctype.groupAll')}
          />
        </View>
      ) : null}
      <SelectionBar files={files} records={records} />
      <OutcomeLine files={files} />
    </View>
  );
}

/** The picker for the files a member chose; one file starts on the type it has or was recognised as. */
export function FileTypePicker({ files }: Readonly<{ files: FileTypes }>) {
  const copyOf = useCopy();
  const { picking } = files;
  const [only] = picking?.length === 1 ? picking : [];
  const file = only ? fileTypeOf(only, bookOf(files.types)) : undefined;
  return (
    <TypeSheet
      visible={picking !== null}
      types={files.types}
      audience="firm"
      current={file?.chosen ? file.type?.docType : undefined}
      recognised={file?.guess}
      confirmLabel={
        only
          ? copyOf('firm.doctype.save')
          : copyOf('firm.doctype.saveMany', { count: String(picking?.length ?? 0) })
      }
      busy={files.busy}
      facts={(type) => <TypeFacts type={type} />}
      onPick={files.apply}
      onClose={files.closePicker}
    />
  );
}
