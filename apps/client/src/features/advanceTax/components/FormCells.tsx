import type { AdvanceTaxCell, AdvanceTaxResult } from '@taxfiller/api-types';
import { useState } from 'react';
import { View } from 'react-native';
import { Announcement } from '../../../components/announcer';
import { Mark } from '../../../components/Mark';
import { Section } from '../../../components/Section';
import { Card, SecondaryButton, Text } from '../../../components/ui';
import { moneyWords } from '../../../i18n/money';
import { useCopy } from '../../../i18n/useCopy';
import { localText } from '../../../interview/logic';
import { usePlatform } from '../../../platform';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import { cellPlace, isAmount } from '../model/words';

type Copied = 'no' | 'yes' | 'failed';

/** Copies the amount as the engine wrote it and says whether it worked. */
function CopyAmount({ cell }: Readonly<{ cell: AdvanceTaxCell }>) {
  const { clipboard } = usePlatform();
  const { lang } = useI18n();
  const colors = useColors();
  const copyOf = useCopy();
  const [copied, setCopied] = useState<Copied>('no');
  if (!clipboard.available) return null;
  const label = copyOf(copied === 'yes' ? 'advanceTax.copied' : 'advanceTax.copy');
  return (
    <>
      <SecondaryButton
        testID={`copy-${cell.key}`}
        label={label}
        accessibilityLabel={`${label}: ${localText(cell.name, lang)}`}
        onPress={() => {
          void clipboard.copy(cell.value).then((ok) => {
            setCopied(ok ? 'yes' : 'failed');
          });
        }}
      />
      {copied === 'yes' ? <Announcement message={copyOf('advanceTax.copied')} /> : null}
      {copied === 'failed' ? (
        <Text color={colors.error} accessibilityRole="alert" testID={`copy-failed-${cell.key}`}>
          {copyOf('advanceTax.copyFailed')}
        </Text>
      ) : null}
    </>
  );
}

function CellCard({ cell, currency }: Readonly<{ cell: AdvanceTaxCell; currency: string }>) {
  const { lang } = useI18n();
  const colors = useColors();
  const copyOf = useCopy();
  const money = isAmount(cell.value);
  return (
    <Card testID={`cell-${cell.key}`}>
      <Text>{localText(cell.name, lang)}</Text>
      <Text variant="answer" testID={`cell-value-${cell.key}`}>
        {money ? moneyWords(cell.value, currency, lang) : cell.value}
      </Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.sm }}>
        <Text variant="caption" color={colors.textSecondary}>
          {cellPlace(cell, copyOf)}
        </Text>
        {cell.verify ? <Mark tone="warning" label={copyOf('advanceTax.form.check')} /> : null}
      </View>
      {money ? <CopyAmount cell={cell} /> : null}
    </Card>
  );
}

/** The amounts for the declaration, each with its place on the form and a button that copies it. */
export function FormCells({
  cells,
  result,
}: Readonly<{ cells: AdvanceTaxCell[]; result: AdvanceTaxResult }>) {
  const copyOf = useCopy();
  if (cells.length === 0) return null;
  return (
    <Section
      testID="advance-tax-cells"
      title={copyOf('advanceTax.form.title', { code: result.form.code })}
      intro={copyOf('advanceTax.form.intro')}
    >
      {cells.map((cell) => (
        <CellCard key={cell.key} cell={cell} currency={result.currency} />
      ))}
    </Section>
  );
}
