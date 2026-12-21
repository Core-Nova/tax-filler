import { useEffect, useState } from 'react';
import { Platform, ScrollView, View, useWindowDimensions } from 'react-native';
import { useRouter } from 'expo-router';
import { toHref } from '../../../platform';
import { Area } from '../../../components/buttons';
import { LinkButton, SecondaryButton, Text } from '../../../components/ui';
import { useColors, useI18n } from '../../../providers';
import { radius, size, space, stroke } from '../../../theme/tokens';
import type { KeyValueStore } from '../../../platform/keyValueStore';
import { COOKIE_NOTICE_HREF } from '../model/links';
import { type CookieConsentController, useCookieConsent } from '../hooks/useCookieConsent';
import {
  CONSENT_PURPOSES,
  type Clock,
  type ConsentPurpose,
  type ConsentRecord,
  allPurposes,
} from '../model/consent';
import { closeCookieSettings, openCookieSettings } from '../model/consentStore';
import { PurposeSwitch } from './PurposeSwitch';
import { StorageList } from './StorageList';
import { focusCookieSettingsLink } from './CookieSettingsFooter';

/** Focus lands here when the settings open, so a keyboard or screen-reader user starts at their top. */
const SETTINGS_HEADING_ID = 'cookie-settings-heading';

/** The two answers of the banner: the same variant, size and position in the row, so neither is nudged. */
function ChoiceButtons({ onAccept, onDecline }: { onAccept: () => void; onDecline: () => void }) {
  const { t } = useI18n();
  const cell = { flexGrow: 1, flexBasis: 140 } as const;
  return (
    <Area name="cookie-banner">
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.md }}>
        <View style={cell}>
          <SecondaryButton testID="cookie-accept" label={t('cookies.accept')} onPress={onAccept} />
        </View>
        <View style={cell}>
          <SecondaryButton
            testID="cookie-decline"
            label={t('cookies.decline')}
            onPress={onDecline}
          />
        </View>
      </View>
    </Area>
  );
}

function Banner({ onAccept, onDecline }: { onAccept: () => void; onDecline: () => void }) {
  const { t } = useI18n();
  const colors = useColors();
  const router = useRouter();
  return (
    <View
      testID="cookie-banner"
      role="region"
      aria-label={t('cookies.region')}
      style={{ gap: space.md }}
    >
      <Text variant="label" accessibilityRole="header" aria-level={2}>
        {t('cookies.banner.title')}
      </Text>
      <Text variant="caption" color={colors.textSecondary}>
        {t('cookies.banner.body')}
      </Text>
      <ChoiceButtons onAccept={onAccept} onDecline={onDecline} />
      <LinkButton
        testID="cookie-open-settings"
        label={t('cookies.settings')}
        onPress={openCookieSettings}
        align="flex-start"
      />
      <LinkButton
        testID="cookie-notice-link"
        label={t('cookies.notice')}
        onPress={() => router.push(toHref(COOKIE_NOTICE_HREF))}
        align="flex-start"
      />
    </View>
  );
}

function SettingsPanel({
  record,
  onSave,
}: {
  record: ConsentRecord | null;
  onSave: (purposes: Record<ConsentPurpose, boolean>) => void;
}) {
  const { t } = useI18n();
  const colors = useColors();
  // nothing is pre-ticked: the switches start from the stored decision, else all off
  const [draft, setDraft] = useState<Record<ConsentPurpose, boolean>>(
    record?.purposes ?? allPurposes(false),
  );
  useEffect(() => {
    if (Platform.OS === 'web') document.getElementById(SETTINGS_HEADING_ID)?.focus();
  }, []);
  return (
    <View
      testID="cookie-settings"
      role="region"
      aria-label={t('cookies.settings.title')}
      style={{ gap: space.md }}
    >
      <View nativeID={SETTINGS_HEADING_ID} tabIndex={-1}>
        <Text variant="label" accessibilityRole="header" aria-level={2}>
          {t('cookies.settings.title')}
        </Text>
      </View>
      <Text variant="caption" color={colors.textSecondary}>
        {t('cookies.settings.intro')}
      </Text>
      <View testID="cookie-necessary" accessibilityRole="text" style={{ gap: space.xs }}>
        <Text variant="answer">{t('cookies.necessary.title')}</Text>
        <Text variant="caption" color={colors.textSecondary}>
          {t('cookies.necessary.body')}
        </Text>
        <Text variant="label">{t('cookies.necessary.state')}</Text>
      </View>
      {CONSENT_PURPOSES.map((purpose) => (
        <PurposeSwitch
          key={purpose}
          purpose={purpose}
          checked={draft[purpose]}
          onChange={(value) => setDraft({ ...draft, [purpose]: value })}
        />
      ))}
      <StorageList />
      <Area name="cookie-settings">
        <SecondaryButton
          testID="cookie-save"
          label={t('cookies.save')}
          onPress={() => onSave(draft)}
        />
      </Area>
      <LinkButton
        testID="cookie-back"
        label={t('cookies.back')}
        onPress={closeCookieSettings}
        align="flex-start"
      />
    </View>
  );
}

/** Stores the choice, and puts focus on the footer link so a keyboard user keeps their place. */
function commit(consent: CookieConsentController, purposes: Record<ConsentPurpose, boolean>): void {
  consent.save(purposes);
  focusCookieSettingsLink();
}

/**
 * The cookie consent (V09), mounted once in the root layout below the screens, so it takes room instead of covering
 * the page. Nothing renders unless flag `cookies.consent_banner` is on, the app runs in a browser, and either no current
 * decision exists (the banner) or settings were asked for. Not a wall: nothing is blocked and no focus is trapped.
 */
export function CookieConsent({
  store,
  clock,
}: {
  /** Storage of the record (tests); the app uses the browser's. */
  store?: KeyValueStore | null;
  /** Time of the decision (tests); the app uses the system clock. */
  clock?: Clock;
}) {
  const colors = useColors();
  const { height } = useWindowDimensions();
  const consent = useCookieConsent(store, clock);
  if (!consent.banner && !consent.settings) return null;
  return (
    <View
      testID="cookie-consent"
      style={{
        backgroundColor: colors.surface,
        borderTopWidth: stroke.regular,
        borderTopColor: colors.border,
        borderRadius: radius.card,
        padding: space.lg,
        minHeight: size.touchTarget,
      }}
    >
      <ScrollView style={{ maxHeight: Math.round(height * 0.5) }}>
        {consent.settings ? (
          <SettingsPanel record={consent.record} onSave={(p) => commit(consent, p)} />
        ) : (
          <Banner
            onAccept={() => commit(consent, allPurposes(true))}
            onDecline={() => commit(consent, allPurposes(false))}
          />
        )}
      </ScrollView>
    </View>
  );
}
