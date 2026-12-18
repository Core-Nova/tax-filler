import { useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { ApiError } from '../../../api/client';
import { LinkButton, PrimaryButton, Screen, Text } from '../../../components/ui';
import { fill } from '../../../documents/logic';
import { useAuth, useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import { AckCheckbox } from '../../finish/components/AckCheckbox';
import { setConsentAcceptanceRequired } from '../model/consentGate';
import {
  type ConsentPurpose,
  pendingAcceptance,
  purposeName,
  versionLabel,
} from '../model/consents';

type Load = { status: 'loading' } | { status: 'ready'; pending: ConsentPurpose[] };

/** Loads what must be accepted; nothing pending (or not signed in) goes home. */
function usePending() {
  const { api, state } = useAuth();
  const router = useRouter();
  const [load, setLoad] = useState<Load>({ status: 'loading' });
  useEffect(() => {
    if (state.status === 'signedOut') {
      router.replace('/');
      return;
    }
    if (state.status !== 'signedIn') return;
    api
      .consents()
      .then((c) => setLoad({ status: 'ready', pending: pendingAcceptance(c) }))
      .catch(() => setLoad({ status: 'ready', pending: [] }));
  }, [api, state.status, router]);
  return load;
}

/** Accepts every pending purpose at its version in force, one after the other; answers an error code or null. */
async function acceptAll(
  decide: (body: { purpose: string; version: string; decision: 'given' }) => Promise<unknown>,
  pending: ConsentPurpose[],
): Promise<string | null> {
  try {
    for (const p of pending) {
      await decide({ purpose: p.purpose, version: p.currentVersion, decision: 'given' });
    }
    return null;
  } catch (e) {
    return e instanceof ApiError ? e.code : 'generic';
  }
}

/** The list of documents with a new version: "Terms of service, version 2026-12". */
function PendingList({ pending }: { pending: ConsentPurpose[] }) {
  const { t } = useI18n();
  return (
    <View style={{ gap: space.xs }} testID="updated-terms-list">
      {pending.map((p) => {
        const key = purposeName(p.purpose);
        return (
          <Text key={p.purpose} variant="answer" testID={`updated-terms-${p.purpose}`}>
            {`${key ? t(key) : p.purpose}, ${fill(t('consents.version'), { version: versionLabel(p.currentVersion, t) }).toLowerCase()}`}
          </Text>
        );
      })}
    </View>
  );
}

/** Shown after sign-in while a required document has a version the person has not accepted (D15). */
export function UpdatedTermsScreen() {
  const { api, signOut } = useAuth();
  const { t, errorText } = useI18n();
  const colors = useColors();
  const router = useRouter();
  const load = usePending();
  const [ticked, setTicked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const done = useCallback(() => {
    setConsentAcceptanceRequired(false);
    router.replace('/');
  }, [router]);
  useEffect(() => {
    if (load.status === 'ready' && load.pending.length === 0) done();
  }, [load, done]);

  const accept = useCallback(async () => {
    if (load.status !== 'ready') return;
    setBusy(true);
    setError(undefined);
    const failure = await acceptAll((body) => api.decideConsent(body), load.pending);
    setBusy(false);
    if (failure) setError(failure);
    else done();
  }, [api, load, done]);

  if (load.status === 'loading') {
    return (
      <Screen>
        <ActivityIndicator color={colors.brand} accessibilityLabel={t('common.loading')} />
      </Screen>
    );
  }
  return (
    <Screen
      scroll
      footer={
        <>
          <PrimaryButton
            testID="updated-terms-continue"
            label={t('consents.gate.continue')}
            onPress={() => void accept()}
            loading={busy}
            disabled={!ticked}
          />
          <LinkButton
            testID="updated-terms-sign-out"
            label={t('consents.gate.signOut')}
            onPress={() => void signOut().then(() => router.replace('/'))}
          />
        </>
      }
    >
      <Text variant="question" accessibilityRole="header" testID="updated-terms-title">
        {t('consents.gate.title')}
      </Text>
      <Text>{t('consents.gate.body')}</Text>
      <PendingList pending={load.pending} />
      <AckCheckbox
        testID="updated-terms-tick"
        label={t('consents.gate.accept')}
        checked={ticked}
        onToggle={() => setTicked((v) => !v)}
      />
      {error ? (
        <Text color={colors.error} accessibilityRole="alert" testID="updated-terms-error">
          {error === 'generic' ? t('consents.gate.failed') : errorText(error)}
        </Text>
      ) : null}
    </Screen>
  );
}
