import type { LegalDocument } from '@taxfiller/api-types';
import { View } from 'react-native';
import { LinkButton, Text } from '../../../components/ui';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import { canPrint, printHide, printThePage } from '../../../web/print';
import { type LegalDocumentKey } from '../model/documents';
import { useLegalSave } from '../hooks/useLegalSave';

/**
 * "Print" (browser only) and "Save as a file" (browser: a download of the Markdown text as served; phone: the system share
 * sheet) under a legal text (V15, ЗЕТ чл. 8-10: the person can keep the terms). Not part of the printed page.
 */
export function LegalSaveActions({
  document,
  text,
  language,
}: Readonly<{
  document: LegalDocumentKey;
  text: LegalDocument;
  language: string;
}>) {
  const { t } = useI18n();
  const colors = useColors();
  const { outcome, save } = useLegalSave(document, text, language);
  return (
    <View
      {...printHide}
      accessibilityRole="toolbar"
      aria-label={t('legal.actions.label')}
      testID="legal-actions"
      style={{ gap: space.sm }}
    >
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.lg }}>
        {canPrint ? (
          <LinkButton
            testID="legal-print"
            align="flex-start"
            label={t('legal.print')}
            onPress={printThePage}
          />
        ) : null}
        <LinkButton
          testID="legal-save"
          align="flex-start"
          label={t(canPrint ? 'legal.save' : 'legal.share')}
          onPress={() => void save()}
        />
      </View>
      {outcome === 'idle' ? null : (
        <Text
          variant="caption"
          color={colors.textSecondary}
          accessibilityRole="alert"
          testID="legal-save-status"
        >
          {t(outcome === 'saved' ? 'legal.saved' : 'legal.shared')}
        </Text>
      )}
    </View>
  );
}
