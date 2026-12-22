import { useRouter } from 'expo-router';
import { toHref } from '../../platform';
import { OnboardingScreen } from '../../features/firm/components/OnboardingScreen';

export default function FirmOnboarding() {
  const router = useRouter();
  return (
    <OnboardingScreen
      onOpenClient={(id) => {
        router.push(toHref(`/firm/clients/${id}`));
      }}
    />
  );
}
