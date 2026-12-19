import { View } from 'react-native';
import { Card, PrimaryButton, Text } from '../../../components/ui';
import { useColors } from '../../../providers';
import { space } from '../../../theme/tokens';
import { useCopy } from '../../../i18n/useCopy';
import { type TimerHandle, useTimer } from '../hooks/useTimer';
import { clockText, isOn, type TimerTarget } from '../model/timer';
import { ChipButton } from './FirmParts';

/**
 * The timer on a job, a task or the week (AF24). On this target it shows the clock with pause or resume and stop; with no
 * timer, or one on something else, one button starts it here (and the other is stopped into an entry, which the
 * button says). The clock is a `timer` role that is not announced every second; what happens (started, paused,
 * stopped with its minutes, a refusal) is a polite status line. Every control is a button, so Tab and Enter work.
 */
export function TimerControlView({
  timer: handle,
  target,
  anyTarget = false,
}: {
  timer: TimerHandle;
  target: TimerTarget;
  /** Show a timer that runs on another target too (the week view), instead of the start button. */
  anyTarget?: boolean;
}) {
  const copyOf = useCopy();
  const colors = useColors();
  const timer = handle.timer;
  if (handle.status !== 'ready') return null;
  const here = timer !== null && (anyTarget || isOn(timer, target));
  const status = handle.notice ? copyOf(handle.notice.key, handle.notice.values) : '';
  return (
    <View style={{ gap: space.sm }} testID="timer-control">
      {here && timer ? (
        <>
          <View
            accessibilityRole="timer"
            accessibilityLabel={copyOf(
              timer.paused ? 'firm.timer.clockPaused' : 'firm.timer.clockRunning',
              {
                minutes: String(handle.minutes),
              },
            )}
          >
            <Text testID="timer-clock" variant="answer">
              {clockText(handle.seconds)}
            </Text>
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
            <ChipButton
              testID={timer.paused ? 'timer-resume' : 'timer-pause'}
              label={copyOf(timer.paused ? 'firm.timer.resume' : 'firm.timer.pause')}
              disabled={handle.busy}
              onPress={timer.paused ? handle.resume : handle.pause}
            />
            <PrimaryButton
              testID="timer-stop"
              label={copyOf('firm.timer.stop')}
              loading={handle.busy}
              onPress={handle.stop}
            />
            <ChipButton
              testID="timer-discard"
              label={copyOf('firm.timer.discard')}
              disabled={handle.busy}
              onPress={handle.discard}
            />
          </View>
        </>
      ) : (
        <>
          <PrimaryButton
            testID="timer-start"
            label={copyOf('firm.timer.start')}
            loading={handle.busy}
            onPress={() => handle.start(target)}
          />
          {timer ? (
            <Text variant="caption" color={colors.textSecondary} testID="timer-elsewhere">
              {copyOf('firm.timer.elsewhere', { clock: clockText(handle.seconds) })}
            </Text>
          ) : null}
        </>
      )}
      <Text variant="caption" color={colors.textSecondary} aria-live="polite" testID="timer-status">
        {status}
      </Text>
    </View>
  );
}

/**
 * The timer card of a job, a task or the week (AF24): its title and the control, nothing at all while the firm has time
 * tracking off. [onLogged] is called when a stop made an entry.
 */
export function TimerCard({
  target,
  anyTarget,
  onLogged,
}: {
  target: TimerTarget;
  anyTarget?: boolean;
  onLogged?: () => void;
}) {
  const copyOf = useCopy();
  const timer = useTimer(onLogged);
  if (timer.status !== 'ready') return null;
  return (
    <Card>
      <View style={{ gap: space.sm }} testID="timer-card">
        <Text variant="answer" accessibilityRole="header" aria-level={2}>
          {copyOf('firm.timer.title')}
        </Text>
        <TimerControlView timer={timer} target={target} {...(anyTarget ? { anyTarget } : {})} />
      </View>
    </Card>
  );
}
