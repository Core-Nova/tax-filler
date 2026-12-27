import type { DocumentTypeInfo } from '@taxfiller/api-types';
import { View } from 'react-native';
import { Text } from '../../../components/ui';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import { useReturnUse } from '../hooks/useReturnUse';
import { isSpecialType } from '../model/typeBook';
import { SpecialMark } from './TypeRow';

/** What the app does with a document of this type for the person's return: reads it, asks for its values, or keeps it. */
export function ReturnUseNote({
  caseId,
  type,
}: Readonly<{ caseId: string; type: DocumentTypeInfo }>) {
  const { t } = useI18n();
  const colors = useColors();
  const use = useReturnUse(caseId, type.docType);
  const special = isSpecialType(type);
  if (!use && !special) return null;
  return (
    <View style={{ gap: space.xs }} testID="type-use">
      {special ? <SpecialMark /> : null}
      {use ? (
        <Text color={colors.textSecondary} aria-live="polite" testID={`type-use-${use}`}>
          {t(`doctype.use.${use}`)}
        </Text>
      ) : null}
      {special ? <Text color={colors.textSecondary}>{t('doctype.use.specialKeep')}</Text> : null}
    </View>
  );
}
