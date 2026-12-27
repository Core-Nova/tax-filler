import type { AdvanceTaxResult } from '@taxfiller/api-types';
import { Section } from '../../../components/Section';
import { Card, Text } from '../../../components/ui';
import { useCopy } from '../../../i18n/useCopy';
import { localText } from '../../../interview/logic';
import { useColors, useI18n } from '../../../providers';
import { LegalBasis } from './LegalBasis';

/** How the person files and pays it: in the portal of the tax authority. No file is made, and the page says so. */
export function HowTo({ form }: Readonly<{ form: AdvanceTaxResult['form'] }>) {
  const { lang } = useI18n();
  const colors = useColors();
  const copyOf = useCopy();
  const steps = [
    copyOf('advanceTax.how.file', { code: form.code }),
    localText(form.filingNote, lang),
    copyOf('advanceTax.how.pay'),
  ].filter((step) => step !== '');
  return (
    <Section testID="advance-tax-how" title={copyOf('advanceTax.how.title')}>
      <Card>
        <Text variant="label">{localText(form.name, lang)}</Text>
        {steps.map((step) => (
          <Text key={step}>{step}</Text>
        ))}
        {form.fileAvailable ? null : (
          <Text variant="caption" color={colors.textSecondary} testID="advance-tax-no-file">
            {localText(form.fileNote, lang)}
          </Text>
        )}
        <LegalBasis legalRef={form.legalRef} />
      </Card>
    </Section>
  );
}
