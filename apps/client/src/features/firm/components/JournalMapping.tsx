import { View } from 'react-native';
import { Field, PrimaryButton, Text } from '../../../components/ui';
import { useCopy } from '../../../i18n/useCopy';
import { useColors } from '../../../providers';
import { space } from '../../../theme/tokens';
import { type DraftRow, newRow } from '../model/journal';
import { Caption } from './FileParts';
import { ChipButton } from './FirmParts';

interface RowProps {
  row: DraftRow;
  index: number;
  onChange: (row: DraftRow) => void;
  onRemove: () => void;
}

function MappingRow({ row, index, onChange, onRemove }: Readonly<RowProps>) {
  const copyOf = useCopy();
  return (
    <View
      accessibilityRole="listitem"
      testID={`journal-row-${String(index)}`}
      style={{ gap: space.sm, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-end' }}
    >
      <View style={{ flexGrow: 1, flexBasis: 140 }}>
        <Field
          testID={`journal-source-${String(index)}`}
          label={copyOf('firm.journal.map.source')}
          value={row.source}
          onChangeText={(source) => {
            onChange({ ...row, source });
          }}
          autoCapitalize="none"
          maxLength={32}
        />
      </View>
      <View style={{ flexGrow: 1, flexBasis: 140 }}>
        <Field
          testID={`journal-target-${String(index)}`}
          label={copyOf('firm.journal.map.target')}
          value={row.target}
          onChangeText={(target) => {
            onChange({ ...row, target });
          }}
          autoCapitalize="none"
          maxLength={32}
        />
      </View>
      <View style={{ flexGrow: 2, flexBasis: 180 }}>
        <Field
          testID={`journal-label-${String(index)}`}
          label={copyOf('firm.journal.map.label')}
          value={row.label}
          onChangeText={(label) => {
            onChange({ ...row, label });
          }}
          maxLength={100}
        />
      </View>
      <ChipButton
        testID={`journal-remove-${String(index)}`}
        label="×"
        accessibilityLabel={copyOf('firm.journal.map.remove', { n: String(index + 1) })}
        onPress={onRemove}
      />
    </View>
  );
}

interface MappingProps {
  draft: DraftRow[];
  version: number;
  problem: string | null;
  busy: boolean;
  dirty: boolean;
  onChange: (draft: DraftRow[]) => void;
  onSave: () => void;
}

/** The account mapping of the chosen entity as an editable table: add and remove rows, save with the version read. */
export function JournalMapping({
  draft,
  version,
  problem,
  busy,
  dirty,
  onChange,
  onSave,
}: Readonly<MappingProps>) {
  const copyOf = useCopy();
  const colors = useColors();
  return (
    <View style={{ gap: space.sm }} testID="journal-mapping">
      <Text variant="answer" accessibilityRole="header" aria-level={3}>
        {copyOf('firm.journal.map')}
      </Text>
      <Caption text={copyOf('firm.journal.map.note', { version: String(version) })} />
      {draft.length === 0 ? (
        <Text color={colors.textSecondary} testID="journal-map-empty">
          {copyOf('firm.journal.map.empty')}
        </Text>
      ) : (
        <View accessibilityRole="list" style={{ gap: space.md }}>
          {draft.map((row, index) => (
            <MappingRow
              key={row.key}
              row={row}
              index={index}
              onChange={(next) => {
                onChange(draft.map((r) => (r.key === row.key ? next : r)));
              }}
              onRemove={() => {
                onChange(draft.filter((r) => r.key !== row.key));
              }}
            />
          ))}
        </View>
      )}
      {problem ? (
        <Text accessibilityRole="alert" color={colors.error} testID="journal-map-problem">
          {copyOf(problem)}
        </Text>
      ) : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
        <ChipButton
          testID="journal-add-row"
          label={copyOf('firm.journal.map.add')}
          onPress={() => {
            onChange([...draft, newRow()]);
          }}
        />
        <PrimaryButton
          testID="journal-save"
          label={copyOf('firm.journal.map.save')}
          disabled={busy || !dirty}
          onPress={onSave}
        />
      </View>
    </View>
  );
}
