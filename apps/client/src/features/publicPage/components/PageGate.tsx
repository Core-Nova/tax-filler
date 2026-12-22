import type { ReactNode } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { PrimaryButton, Screen, Text } from '../../../components/ui';
import { useLoad } from '../../../api/query/useLoad';
import { useCopy } from '../../../i18n/useCopy';
import { useColors } from '../../../providers';
import { space } from '../../../theme/tokens';
import { useFlag } from '../../flags/useFlag';
import type { PublicPageApi } from '../api/publicPageApi';
import { PUBLIC_PAGE_FLAG, isSlug, type PublicFirmPage } from '../model/publicPage';

export function Missing({ testID }: Readonly<{ testID: string }>) {
  const copyOf = useCopy();
  return (
    <Screen>
      <Text variant="title" accessibilityRole="header" aria-level={1}>
        {copyOf('pub.missing.title')}
      </Text>
      <Text testID={testID}>{copyOf('pub.missing.text')}</Text>
    </Screen>
  );
}

function Loaded({
  api,
  slug,
  children,
}: Readonly<{
  api: PublicPageApi;
  slug: string;
  children: (page: PublicFirmPage) => ReactNode;
}>) {
  const copyOf = useCopy();
  const colors = useColors();
  const { state, reload } = useLoad(() => api.page(slug), slug);
  if (state.status === 'loading') {
    return (
      <Screen>
        <View style={{ alignItems: 'center', padding: space.xl }}>
          <ActivityIndicator color={colors.brand} accessibilityLabel={copyOf('pub.loading')} />
        </View>
      </Screen>
    );
  }
  if (state.status === 'error') {
    if (state.code === 'not_found') return <Missing testID="pub-missing" />;
    return (
      <Screen>
        <View style={{ gap: space.md }} testID="pub-error" accessibilityRole="alert">
          <Text>
            {copyOf(
              state.code === 'rate_limited' ? 'pub.error.rate_limited_page' : 'pub.error.load',
            )}
          </Text>
          <PrimaryButton testID="pub-retry" label={copyOf('pub.retry')} onPress={reload} />
        </View>
      </Screen>
    );
  }
  return <>{children(state.data)}</>;
}

/**
 * The firm's page for the three screens: with the flag `portal.public_page` off, or an address that is not one, it
 * is the same "no such page" text as an unknown firm or a closed page (404); else the page is read and handed on.
 */
export function PageGate({
  api,
  slug,
  children,
}: Readonly<{
  api: PublicPageApi;
  slug: string;
  children: (page: PublicFirmPage) => ReactNode;
}>) {
  const on = useFlag(PUBLIC_PAGE_FLAG);
  if (!on || !isSlug(slug)) return <Missing testID="pub-missing" />;
  return (
    <Loaded api={api} slug={slug}>
      {children}
    </Loaded>
  );
}
