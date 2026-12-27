import { View } from 'react-native';
import { SignOutAction } from '../../../components/SignOutAction';
import { selectedProps } from '../../../components/selectedState';
import { Tap, Text } from '../../../components/ui';
import type { MessageKey } from '../../../i18n/messages';
import { useColors, useI18n } from '../../../providers';
import { radius, size, space, stroke } from '../../../theme/tokens';
import {
  type OptionalNav,
  type TaxpayerNavItem,
  isCurrentNav,
  navItems,
} from '../model/taxpayerNav';

function SidebarItem({
  item,
  current,
  onNavigate,
}: Readonly<{
  item: TaxpayerNavItem;
  current: boolean;
  onNavigate: (href: string) => void;
}>) {
  const colors = useColors();
  const { t } = useI18n();
  return (
    <Tap
      testID={`taxpayer-nav-${item.key}`}
      accessibilityRole="link"
      {...selectedProps(current, false, 'link')}
      aria-current={current ? 'page' : undefined}
      onPress={() => {
        onNavigate(item.href);
      }}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: space.md,
        borderRadius: radius.input,
        backgroundColor: current ? colors.brandTint : 'transparent',
      }}
    >
      <Text variant="label" color={current ? colors.brand : colors.text}>
        {t(item.label as MessageKey)}
      </Text>
    </Tap>
  );
}

/** The app's name at the top of the sidebar, as the direction's `.brand`: a square mark and the name. */
function Brand() {
  const colors = useColors();
  const { t } = useI18n();
  const name = t('app.name');
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, padding: space.xs }}>
      <View
        aria-hidden
        style={{
          paddingHorizontal: space.sm,
          paddingVertical: space.xs,
          borderRadius: radius.input,
          backgroundColor: colors.brand,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Text variant="label" color={colors.onBrand}>
          {name.slice(0, 1)}
        </Text>
      </View>
      <Text variant="answer">{name}</Text>
    </View>
  );
}

/**
 * The taxpayer's sidebar on a wide web page (DM08): the return's steps in order, the account and help, and sign out
 * at the foot. The look is the firm workspace's sidebar (Calm professional, `.pro .side`).
 */
export function TaxpayerSidebar({
  pathname,
  optional = {},
  onNavigate,
  onSignOut,
}: Readonly<{
  pathname: string;
  /** The entries behind a flag that are offered (TX20, TX23). */
  optional?: OptionalNav;
  onNavigate: (href: string) => void;
  onSignOut: () => void;
}>) {
  const colors = useColors();
  const { t } = useI18n();
  return (
    <View
      testID="taxpayer-sidebar"
      accessibilityRole="navigation"
      accessibilityLabel={t('taxpayer.nav.label')}
      style={{
        width: size.sidebar,
        padding: space.md,
        gap: space.lg,
        backgroundColor: colors.surface,
        borderRightWidth: stroke.hairline,
        borderColor: colors.border,
      }}
    >
      <Brand />
      <View accessibilityRole="list" style={{ gap: space.xs }}>
        {navItems(optional).map((item) => (
          <View key={item.key} accessibilityRole="listitem">
            <SidebarItem
              item={item}
              current={isCurrentNav(pathname, item.href)}
              onNavigate={onNavigate}
            />
          </View>
        ))}
      </View>
      <View
        style={{
          marginTop: 'auto',
          borderTopWidth: stroke.hairline,
          borderColor: colors.border,
          paddingTop: space.sm,
          alignItems: 'flex-start',
        }}
      >
        <SignOutAction
          link
          testID="taxpayer-sign-out"
          label={t('taxpayer.nav.signOut')}
          onSignOut={onSignOut}
        />
      </View>
    </View>
  );
}
