import { useRouter } from 'expo-router';
import { Image, View } from 'react-native';
import { Card, LinkButton, PrimaryButton, Screen, Text } from '../../../components/ui';
import { useCopy } from '../../../i18n/useCopy';
import { toHref } from '../../../platform';
import { useAuth, useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import type { PublicPageApi } from '../api/publicPageApi';
import { useHttpPublicPageApi } from '../hooks/usePublicPageApi';
import {
  feeKey,
  feeText,
  joinPath,
  pageText,
  recurrenceKey,
  signUpPath,
  type PublicFirmPage,
  type PublicFirmService,
} from '../model/publicPage';
import { PlatformLine, PrivacyBlock, TraderBlock } from './FirmIdentity';
import { PageGate } from './PageGate';
import '../../../i18n/publicPageCatalog';

function ServiceRow({ service }: Readonly<{ service: PublicFirmService }>) {
  const colors = useColors();
  const { lang } = useI18n();
  const copyOf = useCopy();
  const fee = feeText(service, lang);
  const repeats = recurrenceKey(service);
  const feeLine = fee ? copyOf(feeKey(service), { fee }) : copyOf('pub.fee.ask');
  const line = fee && repeats ? `${feeLine} · ${copyOf(repeats)}` : feeLine;
  return (
    <View testID={`pub-service-${service.key}`} style={{ gap: 2 }} accessibilityRole="text">
      <Text variant="answer">{service.name}</Text>
      {service.description ? <Text color={colors.textSecondary}>{service.description}</Text> : null}
      <Text variant="caption" color={colors.textSecondary}>
        {line}
      </Text>
    </View>
  );
}

function Services({ services }: Readonly<{ services: readonly PublicFirmService[] }>) {
  const copyOf = useCopy();
  if (services.length === 0) return null;
  return (
    <Card>
      <View style={{ gap: space.md }} testID="pub-services">
        <Text variant="title" accessibilityRole="header" aria-level={2}>
          {copyOf('pub.services')}
        </Text>
        {services.map((service) => (
          <ServiceRow key={service.key} service={service} />
        ))}
      </View>
    </Card>
  );
}

function Actions({ page, slug }: Readonly<{ page: PublicFirmPage; slug: string }>) {
  const copyOf = useCopy();
  const router = useRouter();
  const { state, signIn } = useAuth();
  if (!page.signUpOpen) {
    return <Text testID="pub-closed">{copyOf('pub.closed')}</Text>;
  }
  const signedIn = state.status === 'signedIn';
  return (
    <View style={{ gap: space.sm }} testID="pub-actions">
      {signedIn ? (
        <PrimaryButton
          testID="pub-join"
          label={copyOf('pub.join')}
          onPress={() => {
            router.push(toHref(joinPath(slug)));
          }}
        />
      ) : (
        <>
          <PrimaryButton
            testID="pub-sign-up"
            label={copyOf('pub.signUp')}
            onPress={() => {
              router.push(toHref(signUpPath(slug)));
            }}
          />
          <LinkButton
            testID="pub-have-account"
            align="flex-start"
            label={copyOf('pub.haveAccount')}
            onPress={signIn}
          />
        </>
      )}
    </View>
  );
}

function PageBody({ page, slug }: Readonly<{ page: PublicFirmPage; slug: string }>) {
  const { lang } = useI18n();
  const copyOf = useCopy();
  const colors = useColors();
  const intro = pageText(page.intro, lang);
  const how = pageText(page.howItWorks, lang);
  const name = page.name ?? copyOf('pub.firmFallback');
  return (
    <Screen wide scroll>
      <View style={{ gap: space.md }} testID="pub-page">
        {page.logoUrl ? (
          <Image
            testID="pub-logo"
            source={{ uri: page.logoUrl }}
            accessibilityLabel={copyOf('pub.logo', { name })}
            style={{ width: 160, height: 64 }}
            resizeMode="contain"
          />
        ) : null}
        <Text variant="title" accessibilityRole="header" aria-level={1} testID="pub-name">
          {name}
        </Text>
        {intro ? <Text testID="pub-intro">{intro}</Text> : null}
        <Services services={page.services} />
        {how ? (
          <Card>
            <View style={{ gap: space.sm }} testID="pub-how">
              <Text variant="title" accessibilityRole="header" aria-level={2}>
                {copyOf('pub.how')}
              </Text>
              <Text color={colors.text}>{how}</Text>
            </View>
          </Card>
        ) : null}
        <PrivacyBlock page={page} />
        <Actions page={page} slug={slug} />
        <TraderBlock page={page} />
        <PlatformLine page={page} />
      </View>
    </Screen>
  );
}

function WithHttpApi({ slug }: Readonly<{ slug: string }>) {
  return <PublicPageView slug={slug} api={useHttpPublicPageApi()} />;
}

function PublicPageView({ slug, api }: Readonly<{ slug: string; api: PublicPageApi }>) {
  return (
    <PageGate api={api} slug={slug}>
      {(page) => <PageBody page={page} slug={slug} />}
    </PageGate>
  );
}

/** A firm's public page without sign-in (AF56, flag `portal.public_page`): name, logo, services with fee, how it works. */
export function PublicPageScreen({ slug, api }: Readonly<{ slug: string; api?: PublicPageApi }>) {
  return api ? <PublicPageView slug={slug} api={api} /> : <WithHttpApi slug={slug} />;
}
