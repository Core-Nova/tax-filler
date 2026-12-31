import { View } from 'react-native';
import { PrimaryButton, Text } from '../../../components/ui';
import { fill } from '../../../documents/logic';
import type { MessageKey } from '../../../i18n/messages';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import type { ExportState } from '../hooks/useDataExport';
import { isExportPart } from '../model/format';

/** Which parts of the export failed, in the person's words. */
function partsText(parts: string[], t: (key: MessageKey) => string): string {
  return parts
    .map((p) => (isExportPart(p) ? t(`account.export.part.${p}` as MessageKey) : p))
    .join(', ');
}

/** "Your data": what the file holds, the download button and how it ended. */
export function ExportSection({ state, onStart }: { state: ExportState; onStart: () => void }) {
  const { t, errorText } = useI18n();
  const colors = useColors();
  return (
    <View style={{ gap: space.md }} testID="export-section">
      <Text variant="label" color={colors.textSecondary} accessibilityRole="header">
        {t('account.export.title')}
      </Text>
      <Text>{t('account.export.body')}</Text>
      <PrimaryButton
        testID="download-data"
        label={t('account.export.button')}
        loading={state.status === 'working'}
        onPress={onStart}
      />
      {state.status === 'working' ? (
        <Text aria-live="polite" color={colors.textSecondary} testID="export-working">
          {t('account.export.working')}
        </Text>
      ) : null}
      {state.status === 'done' ? (
        <Text aria-live="polite" color={colors.success} testID="export-done">
          {fill(t(state.how === 'shared' ? 'account.export.shared' : 'account.export.done'), {
            file: state.fileName,
          })}
        </Text>
      ) : null}
      {state.status === 'done' && state.short ? (
        <Text aria-live="polite" testID="export-short">
          {t('account.export.short')}
        </Text>
      ) : null}
      {state.status === 'failed' ? (
        <Text color={colors.error} accessibilityRole="alert" testID="export-error">
          {state.code === 'export_incomplete'
            ? fill(t('account.export.partial'), { parts: partsText(state.parts, t) })
            : errorText(state.code)}
        </Text>
      ) : null}
    </View>
  );
}
