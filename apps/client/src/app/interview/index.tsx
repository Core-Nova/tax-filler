import { InterviewScreen } from '../../features/questionnaire/components/InterviewScreen';

/** /interview has no question of its own: it redirects to the current question's address. */
export default function InterviewIndex() {
  return <InterviewScreen routeKey={undefined} />;
}
