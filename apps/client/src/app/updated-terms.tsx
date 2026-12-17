import { UpdatedTermsScreen } from '../features/account/components/UpdatedTermsScreen';

/** "We updated our terms" after sign-in, while a required document has a newer version (D15, flag `account.consent_gate`). */
export default function UpdatedTermsRoute() {
  return <UpdatedTermsScreen />;
}
