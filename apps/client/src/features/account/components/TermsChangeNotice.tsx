import { useQuery, useQueryClient } from '@tanstack/react-query';
import { usePathname, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { ScrollView, View, useWindowDimensions } from 'react-native';
import { LinkButton, Text } from '../../../components/ui';
import { fill } from '../../../documents/logic';
import { sofiaDay } from '../../../i18n/dates';
import { toHref } from '../../../platform';
import { useAuth, useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import { errorCodeOf } from '../../../api/query/apiError';
import { queryKeys } from '../../../api/query/keys';
import { useApiMutation } from '../../../api/query/useApiMutation';
import { consentsQuery } from '../api/accountQueries';
import { changesText, effectiveLabel, legalPath } from '../model/consents';
import { type TermsChange, termsChangeOn } from '../model/termsNotice';
import { UPDATED_TERMS_PATH } from './ConsentGate';

/** The summary may be long (2000 characters): it scrolls inside this share of the window, the screen stays usable. */
const MAX_SHARE = 0.25;

/**
 * "I accept", for a version that will have to be accepted: nobody has to before their month has passed, but anyone may.
 * The answer is the new state of the consents, so the notice goes away with it.
 */
function AcceptNow({ change }: Readonly<{ change: TermsChange }>) {
  const { t, errorText } = useI18n();
  const colors = useColors();
  const { api } = useAuth();
  const client = useQueryClient();
  const { mutate, isPending, error } = useApiMutation({
    mutationFn: () =>
      api.decideConsent({
        purpose: change.purpose.purpose,
        version: change.purpose.currentVersion,
        decision: 'given',
      }),
    onSuccess: (consents) => {
      client.setQueryData(queryKeys.account.consents(), consents);
    },
  });
  return (
    <>
      <LinkButton
        testID="terms-notice-accept"
        label={t('consents.notice.accept')}
        align="flex-start"
        onPress={() => {
          if (!isPending) mutate();
        }}
      />
      {error ? (
        <Text color={colors.error} accessibilityRole="alert" testID="terms-notice-error">
          {errorText(errorCodeOf(error))}
        </Text>
      ) : null}
    </>
  );
}

/** The notice itself: the day, what changes, the way to the text and the way to close it. */
function Notice({ change, onClose }: Readonly<{ change: TermsChange; onClose: () => void }>) {
  const { t, lang } = useI18n();
  const colors = useColors();
  const router = useRouter();
  const { height } = useWindowDimensions();
  const path = legalPath(change.purpose);
  return (
    <View
      testID="terms-notice"
      role="region"
      aria-label={t('consents.notice.label')}
      style={{
        backgroundColor: colors.surface,
        borderBottomColor: colors.brand,
        borderBottomWidth: 2,
        paddingVertical: space.sm,
        paddingHorizontal: space.lg,
        gap: space.xs,
      }}
    >
      <Text variant="label" testID="terms-notice-title">
        {fill(t('consents.notice.title'), { date: effectiveLabel(change.appliesOn, lang) })}
      </Text>
      <ScrollView style={{ maxHeight: height * MAX_SHARE, flexGrow: 0 }}>
        <Text testID="terms-notice-changes">
          {changesText(change.purpose, lang) ?? t('consents.notice.noSummary')}
        </Text>
        <Text testID="terms-notice-rights">{t('consents.notice.rights')}</Text>
      </ScrollView>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: space.lg }}>
        {path ? (
          <LinkButton
            testID="terms-notice-read"
            label={t('consents.notice.read')}
            align="flex-start"
            onPress={() => {
              router.push(toHref(path));
            }}
          />
        ) : null}
        {change.purpose.material ? <AcceptNow change={change} /> : null}
        <LinkButton
          testID="terms-notice-close"
          label={t('consents.notice.close')}
          align="flex-start"
          onPress={onClose}
        />
      </View>
    </View>
  );
}

/**
 * Mounted once in the root layout, above every screen: the notice in the app that terms 1.5 promises 14 days before a new
 * version of the terms applies (ЗЗП чл. 147б, ал. 1), for a version that must be accepted again and for one that need not.
 * No flag: it says nothing until a version with a date is published. Closing it lasts until the app is opened again; it is
 * kept in memory only, so nothing is stored on the device. Not shown while someone acts for a client (consents are the
 * owner's own) nor on the screen that asks for acceptance; a failed read shows nothing, the e-mail is the notice of record.
 */
export function TermsChangeNotice() {
  const { state, api } = useAuth();
  const pathname = usePathname();
  const [closed, setClosed] = useState<string>();
  const own = state.status === 'signedIn' && !state.me.acting;
  const { data } = useQuery({ ...consentsQuery(api), enabled: own });
  const change = own && data ? termsChangeOn(data, sofiaDay(new Date())) : null;
  const version = change?.purpose.currentVersion;
  const close = useCallback(() => {
    setClosed(version);
  }, [version]);
  if (!change || closed === version || pathname === UPDATED_TERMS_PATH) return null;
  return <Notice change={change} onClose={close} />;
}
