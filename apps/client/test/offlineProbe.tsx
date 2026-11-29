import { Pressable, Text, View } from 'react-native';
import { useInterviewStep } from '../src/features/questionnaire/hooks/useInterviewStep';

/** Test harness: shows what useInterviewStep exposes and lets a test give an answer. */
export function QuestionPerScreenProbe({ routeKey }: { routeKey: string }) {
  const step = useInterviewStep(routeKey);
  if (step.load.status === 'error') return <Text testID="probe-failed">{step.load.code}</Text>;
  if (step.load.status !== 'ready' || !step.data) return <Text testID="probe-loading">...</Text>;
  return (
    <View>
      <Text testID="probe-key">{step.data.step.question?.key ?? 'done'}</Text>
      <Text testID="probe-status">{step.saveState}</Text>
      <Text testID="probe-pending">{String(step.pendingValue ?? '')}</Text>
      <Text testID="probe-error">{step.serverError ?? ''}</Text>
      <Pressable testID="give-5000" onPress={() => void step.submit('5000')}>
        <Text>give</Text>
      </Pressable>
      <Pressable testID="probe-retry" onPress={() => void step.retrySave()}>
        <Text>retry</Text>
      </Pressable>
    </View>
  );
}
