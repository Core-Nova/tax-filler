import type { Bootstrap } from '@taxfiller/api-types';
import { useQueryClient } from '@tanstack/react-query';
import { usePathname, useRouter } from 'expo-router';
import type { ReactNode } from 'react';
import { Platform, View, useWindowDimensions } from 'react-native';
import { BOOTSTRAP_KEY } from '../../../api/query/bootstrap';
import { FrameInset } from '../../../components/contentWidth';
import { MAIN_ID, SkipToMain } from '../../../components/SkipToMain';
import { LinkButton, Text } from '../../../components/ui';
import type { MessageKey } from '../../../i18n/messages';
import { toHref } from '../../../platform';
import { useAuth, useColors, useI18n } from '../../../providers';
import { size, space, stroke } from '../../../theme/tokens';
import { type OptionalNav, isCurrentNav, navItems, showsTaxpayerFrame } from '../model/taxpayerNav';
import { useAdvanceTaxOn } from '../../advanceTax';
import { useObligationsOn } from '../../obligations';
import { TaxpayerSidebar } from './TaxpayerSidebar';

/** True when the bootstrap answer says this person belongs in the firm workspace or the portal instead. */
function useElsewhere(): boolean {
  const answer = useQueryClient().getQueryData<Bootstrap>(BOOTSTRAP_KEY);
  return answer?.firm.status === 'ok' || answer?.portal.status === 'ok';
}

/** The top bar of the frame: the section the page belongs to, and the language switch. */
function TopBar({ pathname }: Readonly<{ pathname: string }>) {
  const colors = useColors();
  const { t, toggle } = useI18n();
  const current = navItems({ obligations: true, advanceTax: true }).find((i) =>
    isCurrentNav(pathname, i.href),
  );
  return (
    <View
      testID="taxpayer-top-bar"
      accessibilityLabel={t('taxpayer.top.label')}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: space.md,
        minHeight: size.touchTarget + space.md,
        paddingHorizontal: space.xl,
        backgroundColor: colors.surface,
        borderBottomWidth: stroke.hairline,
        borderColor: colors.border,
      }}
    >
      <Text variant="label" color={colors.textSecondary} testID="taxpayer-top-section">
        {current ? t(current.label as MessageKey) : ''}
      </Text>
      <LinkButton testID="taxpayer-lang-switch" label={t('lang.switch')} onPress={toggle} />
    </View>
  );
}

/** The main column's landmark while framed; nothing extra otherwise (the firm and portal draw their own). */
const MAIN_PROPS = { nativeID: MAIN_ID, role: 'main', tabIndex: -1 } as const;

export interface TaxpayerFrameViewProps {
  framed: boolean;
  pathname: string;
  /** The sidebar entries behind a flag that are offered (TX20, TX23). */
  optional?: OptionalNav;
  onNavigate: (href: string) => void;
  onSignOut: () => void;
  children: ReactNode;
}

/**
 * The frame as drawn: with `framed` the sidebar, the top bar and the main landmark around `children`; without, the
 * same tree with nothing beside them. The tree keeps its shape either way, so moving in or out of the frame never
 * remounts the navigator inside. The screens inside lay out for the width left beside the sidebar (`FrameInset`).
 */
export function TaxpayerFrameView({
  framed,
  pathname,
  optional = {},
  onNavigate,
  onSignOut,
  children,
}: Readonly<TaxpayerFrameViewProps>) {
  return (
    <View testID={framed ? 'taxpayer-frame' : undefined} style={{ flex: 1, flexDirection: 'row' }}>
      {framed ? <SkipToMain /> : null}
      {framed ? (
        <TaxpayerSidebar
          pathname={pathname}
          optional={optional}
          onNavigate={onNavigate}
          onSignOut={onSignOut}
        />
      ) : null}
      <View style={{ flex: 1 }}>
        {framed ? <TopBar pathname={pathname} /> : null}
        <FrameInset inset={framed ? size.sidebar : 0}>
          <View {...(framed ? MAIN_PROPS : {})} style={{ flex: 1 }}>
            {children}
          </View>
        </FrameInset>
      </View>
    </View>
  );
}

/**
 * The signed-in taxpayer's desktop frame (DM08), the firm workspace's shape in the Calm professional direction: the
 * sidebar, a top bar and the main column. Drawn only on the web from the desktop width, on the taxpayer's own pages
 * (`showsTaxpayerFrame`); everywhere else, and on the phone, `children` stand alone as before.
 */
export function TaxpayerFrame({ children }: Readonly<{ children: ReactNode }>) {
  const { width } = useWindowDimensions();
  const pathname = usePathname();
  const router = useRouter();
  const { state, signOut } = useAuth();
  const elsewhere = useElsewhere();
  const obligations = useObligationsOn();
  const advanceTax = useAdvanceTaxOn();
  const signedIn = state.status === 'signedIn';
  const framed = showsTaxpayerFrame({ width, os: Platform.OS, pathname, signedIn, elsewhere });
  return (
    <TaxpayerFrameView
      framed={framed}
      pathname={pathname}
      optional={{ obligations, advanceTax }}
      onNavigate={(href) => {
        router.navigate(toHref(href));
      }}
      onSignOut={() => void signOut()}
    >
      {children}
    </TaxpayerFrameView>
  );
}
