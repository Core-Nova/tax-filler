import type { AdvanceTaxResult, RuleFinding, RuleNote } from '@taxfiller/api-types';
import { View } from 'react-native';
import { Section } from '../../../components/Section';
import { Card, Text } from '../../../components/ui';
import { useCopy } from '../../../i18n/useCopy';
import { localText } from '../../../interview/logic';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import { findingSubject } from '../model/words';
import { LegalBasis } from './LegalBasis';

function Finding({
  finding,
  result,
}: Readonly<{ finding: RuleFinding; result: AdvanceTaxResult }>) {
  const { lang } = useI18n();
  const colors = useColors();
  const copyOf = useCopy();
  const subject = findingSubject(finding, result, lang, copyOf);
  return (
    <View style={{ gap: space.xs }} testID={`finding-${finding.code}`}>
      {subject ? (
        <Text variant="caption" color={colors.textSecondary}>
          {subject}
        </Text>
      ) : null}
      <Text>{localText(finding.text, lang)}</Text>
      <LegalBasis legalRef={finding.legalRef} />
    </View>
  );
}

/** What the engine found in the data: what stops the filing first. Nothing when there is nothing to check. */
export function Findings({ result }: Readonly<{ result: AdvanceTaxResult }>) {
  const colors = useColors();
  const copyOf = useCopy();
  if (result.findings.length === 0) return null;
  const blocking = result.findings.filter((f) => f.severity === 'BLOCKS_FILING');
  const others = result.findings.filter((f) => f.severity !== 'BLOCKS_FILING');
  return (
    <Section testID="advance-tax-findings" title={copyOf('advanceTax.findings.title')}>
      {result.blocked ? (
        <Text color={colors.error} accessibilityRole="alert" testID="advance-tax-blocked">
          {copyOf('advanceTax.result.blocked')}
        </Text>
      ) : null}
      <Card>
        <View style={{ gap: space.lg }}>
          {[...blocking, ...others].map((f) => (
            <Finding key={`${f.code}-${f.ref ?? ''}`} finding={f} result={result} />
          ))}
        </View>
      </Card>
    </Section>
  );
}

/** Notes of the rule pack: what is not confirmed, or what the calculation leaves out. */
export function Notes({
  title,
  intro,
  notes,
  testID,
}: Readonly<{ title: string; intro?: string; notes: RuleNote[]; testID: string }>) {
  const { lang } = useI18n();
  if (notes.length === 0) return null;
  return (
    <Section testID={testID} title={title} {...(intro ? { intro } : {})}>
      {notes.map((n) => (
        <Text key={n.key} variant="label" testID={`${testID}-${n.key}`}>
          {localText(n.text, lang)}
        </Text>
      ))}
    </Section>
  );
}
