import { useRouter } from 'expo-router';
import { toHref } from '../../../platform';
import { View } from 'react-native';
import { Text } from '../../../components/ui';
import { useColors } from '../../../providers';
import { space } from '../../../theme/tokens';
import { useCopy } from '../../../i18n/useCopy';
import { useTimer } from '../hooks/useTimer';
import { clockText } from '../model/timer';
import { ChipButton } from './FirmParts';

/**
 * The running-timer indicator of the firm shell (AF24): shown on every screen while the member has a timer, with its clock,
 * pause or resume, stop and a way to open the job or task it is on. Nothing while there is no timer or the firm has time
 * tracking off.
 */
export function RunningTimerBar() {
  const copyOf = useCopy();
  const colors = useColors();
  const router = useRouter();
  const handle = useTimer();
  const timer = handle.timer;
  if (handle.status !== 'ready' || !timer) return null;
  const target = timer.taskId
    ? ['tasks', timer.taskId]
    : timer.jobId
      ? ['jobs', timer.jobId]
      : null;
  return (
    <View
      testID="running-timer"
      accessibilityRole="toolbar"
      accessibilityLabel={copyOf('firm.timer.barLabel')}
      style={{
        flexDirection: 'row',
        flexWrap: 'wrap',
        alignItems: 'center',
        gap: space.sm,
        paddingHorizontal: space.md,
        paddingVertical: space.xs,
        backgroundColor: colors.surface,
        borderBottomWidth: 1,
        borderBottomColor: colors.border,
      }}
    >
      <View
        accessibilityRole="timer"
        accessibilityLabel={copyOf(
          timer.paused ? 'firm.timer.clockPaused' : 'firm.timer.clockRunning',
          {
            minutes: String(handle.minutes),
          },
        )}
      >
        <Text testID="running-timer-clock">
          {timer.paused
            ? `${clockText(handle.seconds)} ${copyOf('firm.timer.pausedShort')}`
            : clockText(handle.seconds)}
        </Text>
      </View>
      <ChipButton
        testID="running-timer-toggle"
        label={copyOf(timer.paused ? 'firm.timer.resume' : 'firm.timer.pause')}
        disabled={handle.busy}
        onPress={timer.paused ? handle.resume : handle.pause}
      />
      <ChipButton
        testID="running-timer-stop"
        label={copyOf('firm.timer.stop')}
        disabled={handle.busy}
        onPress={handle.stop}
      />
      {target ? (
        <ChipButton
          testID="running-timer-open"
          label={copyOf('firm.timer.open')}
          onPress={() => router.push(toHref(`/firm/record/${target[0]}/${target[1]}`))}
        />
      ) : null}
      <Text
        variant="caption"
        color={colors.textSecondary}
        aria-live="polite"
        testID="running-timer-status"
      >
        {handle.notice ? copyOf(handle.notice.key, handle.notice.values) : ''}
      </Text>
    </View>
  );
}
