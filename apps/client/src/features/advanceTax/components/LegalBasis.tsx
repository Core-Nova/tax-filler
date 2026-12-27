import { Text } from '../../../components/ui';
import { useCopy } from '../../../i18n/useCopy';
import { useColors, useI18n } from '../../../providers';

/** The article a line follows. The pack writes it in Bulgarian only, as the law is, so it is left out in English. */
export function LegalBasis({ legalRef }: Readonly<{ legalRef: string | null }>) {
  const { lang } = useI18n();
  const colors = useColors();
  const copyOf = useCopy();
  if (!legalRef || lang !== 'bg') return null;
  return (
    <Text variant="caption" color={colors.textSecondary}>
      {copyOf('advanceTax.steps.article', { ref: legalRef })}
    </Text>
  );
}
