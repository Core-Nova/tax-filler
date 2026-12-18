import { type Href, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { useI18n } from '../../../providers';
import { BookingHomeCard } from '../../booking/components/BookingHomeCard';
import { FirmFrame } from '../../firm/components/FirmParts';
import { useCopy } from '../../firm/hooks/useCopy';
import { useLoad } from '../../firm/hooks/useLoad';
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
      <PortalGate load={state} name="home" onRetry={reload}>
        {(home) => (
          <HomeView
            home={home}
            busy={busy}
            onRetry={reload}
            onPay={(todo) => router.push(`/portal/invoices/${todo.id}` as Href)}
            onUpload={() => router.push('/portal/documents' as Href)}
            onApprove={(todo) => void approve(todo)}
          />
        )}
      </PortalGate>
      <BookingHomeCard />
      <FeedbackCard />
    </FirmFrame>
  );
}
