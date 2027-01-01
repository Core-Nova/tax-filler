import { useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { LinkButton, PrimaryButton, Screen, Text } from '../../../components/ui';
import { useCopy } from '../../../i18n/useCopy';
import { toHref } from '../../../platform';
import { useAuth, useColors } from '../../../providers';
import { space } from '../../../theme/tokens';
import { AckCheckbox } from '../../finish/components/AckCheckbox';
import type { PublicPageApi } from '../api/publicPageApi';
import { useFirmJoin } from '../hooks/useFirmSignUp';
import { useHttpPublicPageApi } from '../hooks/usePublicPageApi';
import { pagePath, type PublicFirmPage } from '../model/publicPage';
import { PageGate } from './PageGate';
import '../../../i18n/publicPageCatalog';

function JoinForm({
  api,
  page,
  slug,
}: Readonly<{ api: PublicPageApi; page: PublicFirmPage; slug: string }>) {
  const copyOf = useCopy();
  const colors = useColors();
  const router = useRouter();
  const [news, setNews] = useState(false);
  const flow = useFirmJoin(api, slug);
  const name = page.name ?? copyOf('pub.firmFallback');
  if (flow.done) {
    return (
      <Screen>
        <Text variant="title" accessibilityRole="header" aria-level={1}>
          {copyOf('pub.join.doneTitle', { name })}
        </Text>
        <Text testID="pub-join-done" aria-live="polite">
          {copyOf('pub.join.done', { name })}
        </Text>
      </Screen>
    );
  }
  return (
    <Screen
      footer={
        <>
          <PrimaryButton
            testID="pub-join-submit"
            label={copyOf('pub.join.submit')}
            loading={flow.busy}
            onPress={() => {
              void flow.join(news);
            }}
          />
          <LinkButton
            testID="pub-back"
            label={copyOf('pub.backToPage')}
            onPress={() => {
              router.replace(toHref(pagePath(slug)));
            }}
          />
        </>
      }
    >
      <Text variant="title" accessibilityRole="header" aria-level={1}>
        {copyOf('pub.join.title', { name })}
      </Text>
      <Text>{copyOf('pub.join.share', { name })}</Text>
      <View style={{ gap: space.xs }}>
        <AckCheckbox
          testID="pub-news"
          label={copyOf('pub.news')}
          checked={news}
          onToggle={() => {
            setNews(!news);
          }}
        />
      </View>
      {flow.shown ? (
        <Text color={colors.error} accessibilityRole="alert" testID="pub-join-error">
          {copyOf(flow.shown.key, flow.shown.values)}
        </Text>
      ) : null}
    </Screen>
  );
}

function Gate({ slug, api }: Readonly<{ slug: string; api: PublicPageApi }>) {
  const copyOf = useCopy();
  const { state, signIn } = useAuth();
  return (
    <PageGate api={api} slug={slug}>
      {(page) => {
        if (!page.signUpOpen) {
          return (
            <Screen>
              <Text variant="title" accessibilityRole="header" aria-level={1}>
                {copyOf('pub.missing.title')}
              </Text>
              <Text testID="pub-closed">{copyOf('pub.closed')}</Text>
            </Screen>
          );
        }
        if (state.status !== 'signedIn') {
          return (
            <Screen
              footer={
                <PrimaryButton
                  testID="pub-sign-in"
                  label={copyOf('welcome.signIn')}
                  onPress={signIn}
                />
              }
            >
              <Text variant="title" accessibilityRole="header" aria-level={1}>
                {copyOf('pub.join.signedOutTitle')}
              </Text>
              <Text testID="pub-join-signed-out">{copyOf('pub.join.signedOut')}</Text>
            </Screen>
          );
        }
        return <JoinForm api={api} page={page} slug={slug} />;
      }}
    </PageGate>
  );
}

function WithHttpApi({ slug }: Readonly<{ slug: string }>) {
  return <Gate slug={slug} api={useHttpPublicPageApi()} />;
}

/** "Join" for a signed-in account that already exists (AF56): one button and the optional news tick. */
export function JoinScreen({ slug, api }: Readonly<{ slug: string; api?: PublicPageApi }>) {
  return api ? <Gate slug={slug} api={api} /> : <WithHttpApi slug={slug} />;
}
