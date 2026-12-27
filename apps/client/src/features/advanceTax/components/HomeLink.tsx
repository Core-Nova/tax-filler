import { LinkButton } from '../../../components/ui';
import { useCopy } from '../../../i18n/useCopy';

/** The way out of the page, at its top. */
export function HomeLink({ onLeave }: Readonly<{ onLeave: () => void }>) {
  const copyOf = useCopy();
  return (
    <LinkButton
      testID="advance-tax-home"
      align="flex-start"
      label={`‹ ${copyOf('advanceTax.home')}`}
      accessibilityLabel={copyOf('advanceTax.home')}
      onPress={onLeave}
    />
  );
}
