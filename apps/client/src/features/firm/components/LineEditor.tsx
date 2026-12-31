import { useState } from 'react';
import { View } from 'react-native';
import { Field } from '../../../components/ui';
import { useCopy } from '../../../i18n/useCopy';
import { space } from '../../../theme/tokens';
import { LINE_START, type LineForm, lineProblem, vatRates } from '../model/billing';
import { ChoiceRow, patchOf } from './FileParts';
import { ChipButton } from './FirmParts';

/**
 * One new line of a document: what, how many, at what price and VAT; at 0% also the ground for no VAT. `add` hands
 * the line over once it is complete.
 */
export function LineEditor({
  id,
  vatRegistered,
  currency,
  onAdd,
}: Readonly<{
  id: string;
  vatRegistered: boolean | undefined;
  /** The currency of the prices, when the document has one already. */
  currency?: string;
  onAdd: (line: LineForm) => void;
}>) {
  const copyOf = useCopy();
  const rates = vatRates(vatRegistered);
  const [line, setLine] = useState<LineForm>(LINE_START);
  const [shown, setShown] = useState(false);
  const issue = shown ? lineProblem(line) : null;
  const vatRate = rates.includes(line.vatRate) ? line.vatRate : (rates[0] ?? '0');
  const set = patchOf(setLine);
  return (
    <View style={{ gap: space.sm }}>
      <Field
        testID={`${id}-description`}
        label={copyOf('firm.bill.lineDescription')}
        value={line.description}
        onChangeText={(description) => {
          set({ description });
        }}
        {...(issue === 'description' ? { error: copyOf('firm.bill.lineDescriptionMissing') } : {})}
      />
      <Field
        testID={`${id}-quantity`}
        label={copyOf('firm.bill.lineQuantity')}
        value={line.quantity}
        onChangeText={(quantity) => {
          set({ quantity });
        }}
        keyboardType="decimal-pad"
        {...(issue === 'quantity' ? { error: copyOf('firm.bill.lineQuantityInvalid') } : {})}
      />
      <Field
        testID={`${id}-price`}
        label={copyOf('firm.bill.linePrice')}
        hint={
          currency ? copyOf('firm.bill.priceIn', { currency }) : copyOf('firm.eng.currencyHint')
        }
        value={line.unitPrice}
        onChangeText={(unitPrice) => {
          set({ unitPrice });
        }}
        keyboardType="decimal-pad"
        {...(issue === 'price' ? { error: copyOf('firm.eng.amountInvalid') } : {})}
      />
      <ChoiceRow
        id={`${id}-vat`}
        choices={rates.map((r) => ({ value: r, label: `${r}%` }))}
        value={vatRate}
        onChange={(rate) => {
          set({ vatRate: rate });
        }}
      />
      {vatRate === '0' ? (
        <Field
          testID={`${id}-no-vat-reason`}
          label={copyOf('firm.bill.noVatReason')}
          hint={copyOf(
            vatRegistered === false
              ? 'firm.bill.noVatReasonFromSettings'
              : 'firm.bill.noVatReasonHint',
          )}
          value={line.noVatReason ?? ''}
          onChangeText={(noVatReason) => {
            set({ noVatReason });
          }}
        />
      ) : null}
      <ChipButton
        testID={`${id}-add`}
        label={copyOf('firm.bill.lineAdd')}
        onPress={() => {
          setShown(true);
          if (lineProblem(line)) return;
          onAdd({ ...line, vatRate });
          setLine(LINE_START);
          setShown(false);
        }}
      />
    </View>
  );
}
