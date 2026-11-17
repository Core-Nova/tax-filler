import { type Href, useRouter } from 'expo-router';
import { SecondaryButton } from '../../../components/ui';
import { useAuth, useI18n } from '../../../providers';
import { nextAfter } from '../api/loaders';

/** Home: on to finishing the return, to the to-finish list or straight to the review. */
export function FinishReturnButton({ caseId }: { caseId: string }) {
  const { api } = useAuth();
  const { t } = useI18n();
  const router = useRouter();
  return (
    <SecondaryButton
      testID="finish-return"
      label={t('home.finish')}
      onPress={() => void nextAfter(api, caseId).then((to) => router.push(to as Href))}
    />
  );
}
