import { useRouter } from 'expo-router';
import { toHref } from '../../../platform';
import { useCallback, useState } from 'react';
import { useI18n } from '../../../providers';
import { FirmFrame } from '../../firm/components/FirmParts';
import { useCopy } from '../../../i18n/useCopy';
import { useLoad } from '../../../api/query/useLoad';
import { usePortal } from '../hooks/PortalProvider';
import { openCheckout } from '../model/open';
import { invoiceRow } from '../model/invoices';
import { InvoiceDetailView, InvoicesView } from './InvoicesView';
import { SavedPaymentSection } from './PaymentMethodsSection';
import { PortalGate } from './PortalParts';

/** The Invoices tab. */
export function InvoicesScreen() {
  const { api, view } = usePortal();
  const router = useRouter();
  const { lang } = useI18n();
  const copyOf = useCopy();
  // AF27: the invoices of the entity chosen in the header
  const key = `${lang}|${view.client ?? ''}|${view.entity ?? ''}`;
  const { state, reload } = useLoad(() => api.invoices(null, view), key);
  return (
    <FirmFrame title={copyOf('portal.tab.invoices')}>
      <PortalGate load={state} name="invoices" onRetry={reload}>
        {(page) => (
          <InvoicesView
            items={page.items}
            onOpen={(id) => router.push(toHref(`/portal/invoices/${id}`))}
          />
        )}
      </PortalGate>
    </FirmFrame>
  );
}

/**
 * One invoice; Pay asks the BFF for the provider's checkout address and opens it (no card data here). With a saved card
 * (AF40) it can also be paid off-session, and the latest payment with a saved method is shown.
 */
export function InvoiceScreen({ id }: { id: string }) {
  const { api } = usePortal();
  const { lang } = useI18n();
  const copyOf = useCopy();
  const { state, reload } = useLoad(() => api.invoice(id), `${lang}|${id}`);
  const [paying, setPaying] = useState(false);
  const [failed, setFailed] = useState(false);

  const pay = useCallback(async () => {
    setPaying(true);
    setFailed(false);
    try {
      const link = await api.pay(id);
      if (!(await openCheckout(link.checkoutUrl))) setFailed(true);
    } catch {
      setFailed(true);
    }
    setPaying(false);
    reload();
  }, [api, id, reload]);

  return (
    <FirmFrame title={copyOf('portal.tab.invoices')}>
      <PortalGate load={state} name="invoice" onRetry={reload}>
        {(record) => (
          <>
            <InvoiceDetailView
              record={record}
              paying={paying}
              failed={failed}
              onPay={() => void pay()}
            />
            <SavedPaymentSection
              invoiceId={id}
              clientId={typeof record.data.clientId === 'string' ? record.data.clientId : undefined}
              payable={invoiceRow(record, lang).payable}
            />
          </>
        )}
      </PortalGate>
    </FirmFrame>
  );
}
