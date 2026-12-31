import { useRouter } from 'expo-router';
import { Linking, View } from 'react-native';
import { Card, LinkButton, Text } from '../../../components/ui';
import { useCopy } from '../../../i18n/useCopy';
import { toHref } from '../../../platform';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import { legalPath } from '../../legal';
import { pageText, privacyLink, type PublicFirmPage } from '../model/publicPage';

/** V47: how the firm handles the data, as its link, its text or both; shown before the sign-up button. */
export function PrivacyBlock({ page }: Readonly<{ page: PublicFirmPage }>) {
  const { lang } = useI18n();
  const copyOf = useCopy();
  const link = privacyLink(page);
  const text = pageText(page.privacyText, lang);
  if (!link && !text) return null;
  const name = page.name ?? page.trader.name;
  return (
    <Card>
      <View style={{ gap: space.sm }} testID="pub-privacy-info">
        <Text variant="title" accessibilityRole="header" aria-level={2}>
          {copyOf('pub.privacyInfo.title', { name })}
        </Text>
        {text ? <Text testID="pub-privacy-text">{text}</Text> : null}
        {link ? (
          <LinkButton
            testID="pub-privacy-url"
            align="flex-start"
            label={copyOf('pub.privacyInfo.link', { name })}
            onPress={() => void Linking.openURL(link)}
          />
        ) : null}
      </View>
    </Card>
  );
}

/** V47: who the firm is in law, all of it (ЗЕТ чл. 4). */
export function TraderBlock({ page }: Readonly<{ page: PublicFirmPage }>) {
  const copyOf = useCopy();
  const colors = useColors();
  const { trader } = page;
  const vat = trader.vatRegistered
    ? copyOf('pub.trader.vat', { number: trader.vatNumber ?? '' })
    : copyOf('pub.trader.noVat');
  const lines = [
    trader.name,
    copyOf('pub.trader.seat', { value: trader.seat }),
    copyOf('pub.trader.address', { value: trader.address }),
    copyOf('pub.trader.phone', { value: trader.phone }),
    copyOf('pub.trader.email', { value: trader.email }),
    copyOf('pub.trader.register', { value: trader.registerEntry }),
    vat,
  ];
  return (
    <View style={{ gap: 2 }} testID="pub-trader">
      <Text variant="label" accessibilityRole="header" aria-level={2}>
        {copyOf('pub.trader.title')}
      </Text>
      {lines.map((line) => (
        <Text key={line} variant="caption" color={colors.textSecondary}>
          {line}
        </Text>
      ))}
    </View>
  );
}

/** The platform only provides the page; its terms are linked. */
export function PlatformLine({ page }: Readonly<{ page: PublicFirmPage }>) {
  const copyOf = useCopy();
  const colors = useColors();
  const router = useRouter();
  return (
    <View style={{ gap: space.xs }}>
      <Text variant="caption" color={colors.textSecondary} testID="pub-platform">
        {copyOf('pub.platform', { name: page.name ?? page.trader.name })}
      </Text>
      <LinkButton
        testID="pub-platform-terms"
        align="flex-start"
        label={copyOf('pub.platform.terms')}
        onPress={() => {
          router.push(toHref(legalPath('terms')));
        }}
      />
    </View>
  );
}
