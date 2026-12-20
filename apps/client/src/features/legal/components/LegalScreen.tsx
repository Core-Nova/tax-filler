import { type Href, useRouter } from 'expo-router';
import { useCallback } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { LinkButton, PrimaryButton, Screen, Text } from '../../../components/ui';
import { fill } from '../../../documents/logic';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import { printHide, printPage } from '../../../web/print';
import { formatDay } from '../model/format';
import { type LegalDocumentKey, legalTitle } from '../model/documents';
import { useLegalDocument } from '../hooks/useLegalDocument';
import { LegalSaveActions } from './LegalSaveActions';
import { MarkdownView } from './MarkdownView';

/** "Version 2026-12, in force from 1 December 2026", or the draft line while no date is set. */
function VersionLine({ version, effective }: { version: string; effective: string | null }) {
  const { t, lang } = useI18n();
  const colors = useColors();
  const when = effective
    ? fill(t('legal.effective'), { date: formatDay(effective, lang) })
    : t('legal.draft');
  return (
    <Text variant="caption" color={colors.textSecondary} testID="legal-version">
      {`${fill(t('legal.version'), { version })}, ${when}`}
    </Text>
  );
}

/** One legal text, readable signed out (V08): title, version and date, then the text. */
export function LegalScreen({ document }: { document: LegalDocumentKey }) {
  const { t, toggle, lang } = useI18n();
  const colors = useColors();
  const router = useRouter();
  const { state, retry } = useLegalDocument(document);
  const back = useCallback(
    () => (router.canGoBack() ? router.back() : router.replace('/' as Href)),
    [router],
  );
  return (
    <Screen
      scroll
      footer={
        <View {...printHide}>
          <LinkButton testID="legal-language" label={t('lang.switch')} onPress={toggle} />
          <LinkButton testID="legal-back" label={t('legal.back')} onPress={back} />
        </View>
      }
    >
      <View {...printPage} style={{ gap: space.md }}>
        <Text variant="question" accessibilityRole="header" testID="legal-title">
          {t(legalTitle(document))}
        </Text>
        {state.status === 'loading' ? (
          <View style={{ padding: space.xl }}>
            <ActivityIndicator color={colors.brand} accessibilityLabel={t('common.loading')} />
          </View>
        ) : null}
        {state.status === 'error' ? (
          <View style={{ gap: space.md }}>
            <Text color={colors.error} accessibilityRole="alert" testID="legal-error">
              {t('legal.loadFailed')}
            </Text>
            <PrimaryButton testID="legal-retry" label={t('common.tryAgain')} onPress={retry} />
          </View>
        ) : null}
        {state.status === 'ready' ? (
          <>
            <VersionLine version={state.document.version} effective={state.document.effective} />
            <LegalSaveActions document={document} text={state.document} language={lang} />
            <MarkdownView markdown={state.document.markdown} />
          </>
        ) : null}
      </View>
    </Screen>
  );
}
