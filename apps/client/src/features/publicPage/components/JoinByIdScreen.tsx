import { useRouter } from 'expo-router';
import { useEffect } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { PrimaryButton, Screen, Text } from '../../../components/ui';
import { useLoad } from '../../../api/query/useLoad';
import { useCopy } from '../../../i18n/useCopy';
import { toHref } from '../../../platform';
import { useColors } from '../../../providers';
import { space } from '../../../theme/tokens';
import { useFlag } from '../../flags/useFlag';
import type { PublicPageApi } from '../api/publicPageApi';
import { useHttpPublicPageApi } from '../hooks/usePublicPageApi';
import { PUBLIC_PAGE_FLAG, isFirmId, joinPath } from '../model/publicPage';
import { Missing } from './PageGate';
import '../../../i18n/publicPageCatalog';

function Resolve({ api, firmId }: Readonly<{ api: PublicPageApi; firmId: string }>) {
  const copyOf = useCopy();
  const colors = useColors();
  const router = useRouter();
  const { state, reload } = useLoad(() => api.slugOf(firmId), firmId);
  const slug = state.status === 'ready' ? state.data.slug : undefined;
  useEffect(() => {
    if (slug) router.replace(toHref(joinPath(slug)));
  }, [slug, router]);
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
  return (
    <Screen>
      <View style={{ alignItems: 'center', padding: space.xl }}>
        <ActivityIndicator color={colors.brand} accessibilityLabel={copyOf('pub.loading')} />
      </View>
    </Screen>
  );
}

function WithHttpApi({ firmId }: Readonly<{ firmId: string }>) {
  return <Resolve api={useHttpPublicPageApi()} firmId={firmId} />;
}

/**
 * The link of the "sign in and join" mail (`/firms/by-id/{firmId}/join`): asks the BFF for the firm's address and moves
 * on to `/firms/{slug}/join`. Flag `portal.public_page` off, an id that is not one, or no open page (404) is the same
 * "this page is not available" text; 429 and network errors offer a retry.
 */
export function JoinByIdScreen({ firmId, api }: Readonly<{ firmId: string; api?: PublicPageApi }>) {
  const on = useFlag(PUBLIC_PAGE_FLAG);
  if (!on || !isFirmId(firmId)) return <Missing testID="pub-missing" />;
  return api ? <Resolve api={api} firmId={firmId} /> : <WithHttpApi firmId={firmId} />;
}
