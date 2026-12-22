import { View } from 'react-native';
import { DangerAction } from '../../../components/ConfirmDialog';
import { PrimaryButton, Text } from '../../../components/ui';
import { formatDate } from '../../../i18n/dates';
import { useCopy } from '../../../i18n/useCopy';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import { type JournalImport, totalsText } from '../model/journal';
import { Caption } from './FileParts';
import { ChipButton } from './FirmParts';

interface PreviewProps {
  item: JournalImport;
  busy: boolean;
  added: boolean;
  onAddUnmapped: () => void;
  onConfirm: () => void;
  onDiscard: () => void;
  onClose: () => void;
}

function Facts({ item }: Readonly<{ item: JournalImport }>) {
  const copyOf = useCopy();
  const { lang } = useI18n();
  const colors = useColors();
  const when = item.confirmedAt ?? item.expiresAt;
  return (
    <View style={{ gap: space.xs }}>
      <Text testID="journal-counts">
        {copyOf('firm.journal.preview.lines', {
          count: String(item.lineCount),
          accounts: String(item.accountCount),
        })}
      </Text>
      <Text testID="journal-range">
        {copyOf('firm.journal.preview.range', {
          from: formatDate(item.dateFrom, lang),
          to: formatDate(item.dateTo, lang),
        })}
      </Text>
      <Text testID="journal-totals">
        {copyOf('firm.journal.preview.totals', { totals: totalsText(item.totals) })}
      </Text>
      {when ? (
        <Text variant="caption" color={colors.textSecondary}>
          {copyOf(
            item.confirmedAt ? 'firm.journal.preview.confirmedAt' : 'firm.journal.preview.expires',
            { date: formatDate(when, lang) },
          )}
        </Text>
      ) : null}
    </View>
  );
}

function Unmapped({
  item,
  added,
  onAdd,
}: Readonly<{
  item: JournalImport;
  added: boolean;
  onAdd: () => void;
}>) {
  const copyOf = useCopy();
  const colors = useColors();
  if (item.unmappedAccounts.length === 0) {
    return <Text testID="journal-all-mapped">{copyOf('firm.journal.preview.allMapped')}</Text>;
  }
  return (
    <View style={{ gap: space.sm }}>
      <Text color={colors.warning} testID="journal-unmapped">
        {copyOf('firm.journal.preview.unmapped', {
          count: String(item.unmappedAccounts.length),
          accounts: item.unmappedAccounts.join(', '),
        })}
      </Text>
      <ChipButton
        testID="journal-add-unmapped"
        label={copyOf('firm.journal.preview.addUnmapped')}
        onPress={onAdd}
      />
      {added ? (
        <View accessibilityLiveRegion="polite">
          <Text variant="caption" testID="journal-added">
            {copyOf('firm.journal.preview.added')}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

/**
 * One import: its counts, totals per currency (decimal strings as the service sent them), period and unmapped accounts.
 * A preview can be confirmed (only when every account is mapped; a question first, since it cannot be undone) or discarded.
 */
export function JournalPreview({
  item,
  busy,
  added,
  onAddUnmapped,
  onConfirm,
  onDiscard,
  onClose,
}: Readonly<PreviewProps>) {
  const copyOf = useCopy();
  const preview = item.status === 'preview';
  const blocked = item.unmappedAccounts.length > 0;
  return (
    <View style={{ gap: space.sm }} testID="journal-preview">
      <Text variant="answer" accessibilityRole="header" aria-level={3}>
        {copyOf(preview ? 'firm.journal.preview' : 'firm.journal.preview.confirmedTitle')}
      </Text>
      <Facts item={item} />
      {preview ? <Unmapped item={item} added={added} onAdd={onAddUnmapped} /> : null}
      {preview ? (
        <View style={{ gap: space.sm }}>
          {blocked ? <Caption text={copyOf('firm.journal.confirm.blocked')} /> : null}
          {blocked ? (
            <PrimaryButton
              testID="journal-confirm"
              label={copyOf('firm.journal.confirm')}
              disabled
              onPress={onConfirm}
            />
          ) : (
            <DangerAction
              testID="journal-confirm"
              label={copyOf('firm.journal.confirm')}
              confirmLabel={copyOf('firm.journal.confirm.yes')}
              title={copyOf('firm.journal.confirm.title')}
              message={copyOf('firm.journal.confirm.message')}
              busy={busy}
              onConfirm={onConfirm}
            />
          )}
          <DangerAction
            testID="journal-discard"
            label={copyOf('firm.journal.discard')}
            confirmLabel={copyOf('firm.journal.discard.yes')}
            title={copyOf('firm.journal.discard.title')}
            message={copyOf('firm.journal.discard.message')}
            busy={busy}
            onConfirm={onDiscard}
          />
        </View>
      ) : null}
      <ChipButton testID="journal-close" label={copyOf('firm.journal.close')} onPress={onClose} />
    </View>
  );
}
