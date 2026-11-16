import { useLocalSearchParams } from 'expo-router';
import { InterviewScreen } from '../../features/questionnaire/components/InterviewScreen';

/** One address per question: /interview/<questionKey>, or /interview/done when all is answered. */
export default function InterviewKey() {
  const { key } = useLocalSearchParams<{ key: string }>();
  return <InterviewScreen routeKey={typeof key === 'string' ? key : undefined} />;
}
