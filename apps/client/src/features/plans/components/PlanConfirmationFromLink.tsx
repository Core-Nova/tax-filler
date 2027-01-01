import { useLocalSearchParams, useRouter } from 'expo-router';
import { useFlag } from '../../flags/useFlag';
import { confirmationOf } from '../model/confirmation';
import { PlanConfirmationText } from './PlanConfirmation';
import '../../../i18n/planCatalog';

/** `/account?confirmation=<purchaseId>`, the link in the confirmation e-mail: the stored confirmation, on top. */
export function PlanConfirmationFromLink() {
  const on = useFlag('billing.withdrawal');
  const router = useRouter();
  const { confirmation } = useLocalSearchParams<{ confirmation?: string | string[] }>();
  const id = confirmationOf(confirmation);
  if (!on || !id) return null;
  return (
    <PlanConfirmationText
      id={id}
      onClose={() => {
        router.setParams({ confirmation: undefined });
      }}
    />
  );
}
