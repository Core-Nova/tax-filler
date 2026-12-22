import { useRouter } from 'expo-router';
import { toHref } from '../../../platform';
import { useCallback, useState } from 'react';
import { useI18n } from '../../../providers';
import { BookingHomeCard } from '../../booking/components/BookingHomeCard';
import { QuestionnaireHomeCard } from '../../clientQuestionnaire/components/QuestionnaireHomeCard';
import { JourneyOrHome } from '../../journey/components/JourneyHome';
import { FirmFrame } from '../../firm/components/FirmParts';
import { useCopy } from '../../../i18n/useCopy';
import { useLoad } from '../../../api/query/useLoad';
import { usePortal } from '../hooks/PortalProvider';
import type { PortalTodo } from '../model/types';
import { FeedbackCard } from './FeedbackCard';
import { HomeView } from './HomeView';
import { PortalGate } from './PortalParts';

/** The Home tab: the to-do list. Paying opens the invoice, uploading opens Documents, approving answers at once. */
export function HomeScreen() {
  const { api, view } = usePortal();
  const router = useRouter();
  const { lang } = useI18n();
  const copyOf = useCopy();
  // AF27: the to-dos of the entity chosen in the header
  const key = `${lang}|${view.client ?? ''}|${view.entity ?? ''}`;
  const { state, reload } = useLoad(() => api.home(view), key);
  const [busy, setBusy] = useState<string | null>(null);

  const approve = useCallback(
    async (todo: PortalTodo) => {
      setBusy(todo.id);
      try {
        await api.approve(todo.id);
      } catch {
        // the list below is read again; a refused answer shows as the to-do still waiting
      }
      setBusy(null);
      reload();
    },
    [api, reload],
  );

  return (
    <FirmFrame title={copyOf('portal.tab.home')}>
      <JourneyOrHome
        fallback={
          <PortalGate load={state} name="home" onRetry={reload}>
            {(home) => (
              <HomeView
                home={home}
                busy={busy}
                onRetry={reload}
                onPay={(todo) => router.push(toHref(`/portal/invoices/${todo.id}`))}
                onUpload={() => router.push('/portal/documents')}
                onApprove={(todo) => void approve(todo)}
              />
            )}
          </PortalGate>
        }
      />
      <QuestionnaireHomeCard />
      <BookingHomeCard />
      <FeedbackCard />
    </FirmFrame>
  );
}
