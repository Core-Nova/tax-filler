import type { DocumentTypeInfo } from '@taxfiller/api-types';
import { View } from 'react-native';
import { selectedProps } from '../../../components/selectedState';
import { Tap, Text } from '../../../components/ui';
import { localText } from '../../../interview/logic';
import { useColors, useI18n } from '../../../providers';
import { radius, size, space, stroke } from '../../../theme/tokens';
import { isSpecialType } from '../model/typeBook';

/** The mark of a type with health or criminal data: a sign and words, never colour alone. */
export function SpecialMark({ testID }: Readonly<{ testID?: string }>) {
  const { t } = useI18n();
  const colors = useColors();
  return (
    <Text variant="caption" color={colors.warning} {...(testID ? { testID } : {})}>
      {`⚠ ${t('doctype.special')}`}
    </Text>
  );
}

/** One type in the picker: its name, what the document is, and the mark when it holds special data. */
export function TypeRow({
  type,
  selected,
  section,
  onPress,
}: Readonly<{
  type: DocumentTypeInfo;
  selected: boolean;
  /** The part of the list the row stands in; the same type may be listed twice (recent and its group). */
  section: string;
  onPress: () => void;
}>) {
  const { t, lang } = useI18n();
  const colors = useColors();
  const title = localText(type.title, lang);
  const help = localText(type.help, lang);
  const special = isSpecialType(type);
  return (
    <Tap
      testID={`type-${section}-${type.docType}`}
      accessibilityRole="button"
      accessibilityLabel={[`${title}.`, help, special ? t('doctype.special') : ''].join(' ').trim()}
      {...selectedProps(selected, false, 'button')}
      onPress={onPress}
      style={({ pressed }) => ({
        minHeight: size.answerButton,
        flexDirection: 'row',
        alignItems: 'center',
        gap: space.md,
        paddingHorizontal: space.lg,
        paddingVertical: space.md,
        borderRadius: radius.card,
        borderWidth: selected ? stroke.strong : stroke.regular,
        borderColor: selected ? colors.brand : colors.border,
        backgroundColor: pressed || selected ? colors.brandTint : colors.surface,
      })}
    >
      <View style={{ flex: 1, gap: space.xs }}>
        <Text variant="label">{title}</Text>
        <Text variant="caption" color={colors.textSecondary}>
          {help}
        </Text>
        {special ? <SpecialMark /> : null}
      </View>
      <Text variant="answer" color={colors.brand}>
        {selected ? '✓' : ' '}
      </Text>
    </Tap>
  );
}
