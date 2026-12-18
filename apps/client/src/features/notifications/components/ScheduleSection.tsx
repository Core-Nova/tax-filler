import { View } from 'react-native';
import { Field, Text } from '../../../components/ui';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import { ChipButton } from '../../firm/components/FirmParts';
import { DIGEST_HOURS, type DigestForm, type QuietHoursForm, quietValid } from '../model/schedule';

/** Quiet hours (Europe/Sofia) and the daily digest of the person's non-urgent e-mail (AF20). */
export function ScheduleSection({
  quiet,
  digest,
  digestAvailable,
  showInvalid,
  onQuiet,
  onDigest,
}: {
  quiet: QuietHoursForm;
  digest: DigestForm;
  digestAvailable: boolean;
  showInvalid: boolean;
  onQuiet: (form: QuietHoursForm) => void;
  onDigest: (form: DigestForm) => void;
}) {
  const { t } = useI18n();
  const colors = useColors();
  const bad = showInvalid && !quietValid(quiet);
  return (
    <View style={{ gap: space.sm }} testID="notif-schedule">
      <Text variant="answer" accessibilityRole="header">
        {t('notif.quiet.title')}
      </Text>
      <Text variant="caption" color={colors.textSecondary}>
        {t('notif.quiet.intro')}
      </Text>
      <ChipButton
        testID="notif-quiet-toggle"
        label={t(quiet.enabled ? 'notif.quiet.on' : 'notif.quiet.off')}
        selected={quiet.enabled}
        onPress={() => onQuiet({ ...quiet, enabled: !quiet.enabled })}
      />
      {quiet.enabled ? (
        <View style={{ gap: space.sm }}>
          <Field
            testID="notif-quiet-start"
            label={t('notif.quiet.start')}
            value={quiet.start}
            onChangeText={(start) => onQuiet({ ...quiet, start })}
          />
          <Field
            testID="notif-quiet-end"
            label={t('notif.quiet.end')}
            value={quiet.end}
            onChangeText={(end) => onQuiet({ ...quiet, end })}
            {...(bad ? { error: t('notif.quiet.invalid') } : {})}
          />
        </View>
      ) : null}
      {digestAvailable ? (
        <View style={{ gap: space.sm }} testID="notif-digest">
          <Text variant="answer" accessibilityRole="header">
            {t('notif.digest.title')}
          </Text>
          <Text variant="caption" color={colors.textSecondary}>
            {t('notif.digest.intro')}
          </Text>
          <ChipButton
            testID="notif-digest-toggle"
            label={t(digest.enabled ? 'notif.digest.on' : 'notif.digest.off')}
            selected={digest.enabled}
            onPress={() => onDigest({ ...digest, enabled: !digest.enabled })}
          />
          {digest.enabled ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
              {DIGEST_HOURS.map((hour) => {
                const label = `${String(hour).padStart(2, '0')}:00`;
                return (
                  <ChipButton
                    key={hour}
                    testID={`notif-digest-hour-${hour}`}
                    label={label}
                    accessibilityLabel={`${t('notif.digest.hour')} ${label}`}
                    selected={digest.hour === hour}
                    onPress={() => onDigest({ ...digest, hour })}
                  />
                );
              })}
            </View>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}
