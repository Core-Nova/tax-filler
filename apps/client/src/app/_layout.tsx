import {
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
  useFonts,
} from '@expo-google-fonts/inter';
import { SourceSerif4_700Bold } from '@expo-google-fonts/source-serif-4';
import { useRootNavigationState, useRouter } from 'expo-router';
import { useEffect } from 'react';
import { View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AppLockProvider } from '../features/appLock/AppLockProvider';
import { ScreenCaptureGuard } from '../features/appLock/components/ScreenCaptureGuard';
import { ConsentGate } from '../features/account/components/ConsentGate';
import { TermsChangeNotice } from '../features/account/components/TermsChangeNotice';
import { PageViewTracker } from '../features/analytics';
import { CookieConsent } from '../features/cookieConsent';
import { AppErrorBoundary, RouteTracker, installErrorReporting } from '../features/errorReporting';
import { ConnectionBanner } from '../features/connection/components/ConnectionBanner';
import { ActingBanner } from '../features/delegation/components/ActingBanner';
import { LegalFooterSlot } from '../features/legal/components/LegalFooterSlot';
import { NotificationLinkHandler } from '../features/links/components/NotificationLinkHandler';
import { TaxpayerFrame } from '../features/taxpayerFrame';
import { WorkspaceGoneNotice } from '../features/workspace/components/WorkspaceGoneNotice';
import { PlatformProvider } from '../platform';
import { ShortcutsHost } from '../components/ShortcutsHost';
import { ThemedStack, ThemedStatusBar } from '../components/ThemedChrome';
import { Providers, useAuth, useUpdateRequired } from '../providers';
import { holdSplash, releaseSplash } from '../startup/splash';

// OP01: unexpected errors go to GlitchTip only with a public DSN and consent (features/errorReporting)
installErrorReporting();
holdSplash(); // R09: the native splash covers the font wait

/** Sends the person to the update screen as soon as the BFF says this version is too old (426). */
function UpdateGate() {
  const required = useUpdateRequired();
  const router = useRouter();
  const ready = Boolean(useRootNavigationState()?.key);
  useEffect(() => {
    if (required && ready) router.replace('/update-app');
  }, [required, ready, router]);
  return null;
}

/** Links from notifications wait until the navigator exists and the person is signed in. */
function LinkGate() {
  const { state } = useAuth();
  return (
    <NotificationLinkHandler
      ready={Boolean(useRootNavigationState()?.key)}
      signedIn={state.status === 'signedIn'}
    />
  );
}

export default function RootLayout() {
  // Inter and Source Serif 4 (headings only) carry Cyrillic; nothing renders until they are
  // ready, so text never reflows.
  const [loaded] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
    SourceSerif4_700Bold,
  });
  useEffect(() => {
    if (loaded) releaseSplash();
  }, [loaded]);
  if (!loaded) return null;
  return (
    <SafeAreaProvider>
      <PlatformProvider>
        <Providers>
          <AppLockProvider>
            <ThemedStatusBar />
            <View style={{ flex: 1 }}>
              <ConnectionBanner />
              <ActingBanner />
              <TermsChangeNotice />
              <WorkspaceGoneNotice />
              <View style={{ flex: 1 }}>
                <AppErrorBoundary>
                  {/* DM08: the taxpayer's sidebar and top bar on a wide web page; nothing on a phone */}
                  <TaxpayerFrame>
                    <ThemedStack />
                  </TaxpayerFrame>
                </AppErrorBoundary>
              </View>
              <CookieConsent />
              <LegalFooterSlot />
            </View>
            <RouteTracker />
            <PageViewTracker />
            <UpdateGate />
            <ConsentGate />
            <LinkGate />
            <ShortcutsHost />
            <ScreenCaptureGuard />
          </AppLockProvider>
        </Providers>
      </PlatformProvider>
    </SafeAreaProvider>
  );
}
