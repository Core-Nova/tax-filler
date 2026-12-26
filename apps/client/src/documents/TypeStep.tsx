import { ScrollView } from 'react-native';
import { LinkButton, SecondaryButton, Text } from '../components/ui';
import { localText } from '../interview/logic';
import { useI18n } from '../providers';
import { space } from '../theme/tokens';
import type { RequiredDoc } from './types';

/** "Which document is this?": the kinds the person's return may need, for a photo added without a kind. */
export function TypeStep({
  types,
  onPick,
  onBack,
}: Readonly<{
  types: readonly RequiredDoc[];
  onPick: (docType: string) => void;
  onBack: () => void;
}>) {
  const { t, lang } = useI18n();
  return (
    <>
      <Text variant="title" accessibilityRole="header">
        {t('capture.whichType')}
      </Text>
      <ScrollView style={{ flexGrow: 0 }} contentContainerStyle={{ gap: space.md }}>
        {types.map((r) => (
          <SecondaryButton
            key={r.docType}
            testID={`capture-type-${r.docType}`}
            label={localText(r.title, lang) || t('documents.other')}
            onPress={() => {
              onPick(r.docType);
            }}
          />
        ))}
        <SecondaryButton
          testID="capture-type-other"
          label={t('documents.other')}
          onPress={() => {
            onPick('other');
          }}
        />
      </ScrollView>
      <LinkButton testID="capture-type-back" label={t('common.back')} onPress={onBack} />
    </>
  );
}
