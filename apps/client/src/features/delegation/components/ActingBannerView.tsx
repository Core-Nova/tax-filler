import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Tap, Text } from '../../../components/ui';
import { fill } from '../../../documents/logic';
import { useColors, useI18n } from '../../../providers';
import { radius, size, space } from '../../../theme/tokens';
import { type Acting, actingRef } from '../model/delegation';
import { formatLastDay, joinYears } from '../model/format';

export interface ActingBannerViewProps {
  acting: Acting;
  busy: boolean;
  failed: boolean;
  onLeave: () => void;
}

/**
 * The permanent "you are acting for a client" strip (N11): whose return, until when, and the way out. A distinct
 * colour (`acting`) that no other element uses, and a full sentence for screen readers.
 */
export function ActingBannerView({ acting, busy, failed, onLeave }: ActingBannerViewProps) {
  const { t, lang } = useI18n();
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const ref = actingRef(acting);
  const until = acting.grantExpiresAt ? formatLastDay(acting.grantExpiresAt, lang) : null;
  const custody = acting.kind === 'custody';
  const years =
    acting.taxYears.length > 0
      ? fill(t('acting.years'), { years: joinYears(acting.taxYears) })
      : null;
  return (
    <View
      testID="acting-banner"
      accessibilityRole="summary"
      style={{
        backgroundColor: colors.acting,
        paddingTop: insets.top + space.sm,
        paddingBottom: space.sm,
        paddingHorizontal: size.screenPadding,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        flexWrap: 'wrap',
        gap: space.sm,
      }}
    >
      <View style={{ flexShrink: 1, gap: space.xs }}>
        <Text variant="label" color={colors.onActing} testID="acting-who">
          {fill(t('acting.banner'), { ref })}
        </Text>
        <Text variant="caption" color={colors.onActing} testID="acting-details">
          {[until ? fill(t('acting.until'), { when: until }) : null, years]
            .filter(Boolean)
            .join(' · ')}
        </Text>
        {failed ? (
          <Text
            variant="caption"
            color={colors.onActing}
            accessibilityRole="alert"
            testID="acting-failed"
          >
            {t('acting.leaveFailed')}
          </Text>
        ) : null}
      </View>
      <Tap
        testID="acting-leave"
        accessibilityRole="button"
        accessibilityLabel={fill(t(custody ? 'acting.backToWorkspaceLabel' : 'acting.leaveLabel'), {
          ref,
        })}
        disabled={busy}
        onPress={onLeave}
        style={{
          justifyContent: 'center',
          paddingHorizontal: space.lg,
          borderRadius: radius.pill,
          borderWidth: 1.5,
          borderColor: colors.onActing,
          opacity: busy ? 0.6 : 1,
        }}
      >
        <Text variant="label" color={colors.onActing}>
          {t(custody ? 'acting.backToWorkspace' : 'acting.leave')}
        </Text>
      </Tap>
    </View>
  );
}
