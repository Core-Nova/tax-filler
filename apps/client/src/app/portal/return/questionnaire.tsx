import { useLocalSearchParams } from 'expo-router';
import { QuestionnaireScreen } from '../../../features/clientQuestionnaire';

/** Her questionnaire for the firm, section by section; `?at=<key>` opens one answered question to change it. */
export default function PortalQuestionnaire() {
  const { at } = useLocalSearchParams<{ at?: string }>();
  return <QuestionnaireScreen at={typeof at === 'string' ? at : undefined} />;
}
