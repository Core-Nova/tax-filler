import { useState } from 'react';
import { View } from 'react-native';
import { Card, Field, PrimaryButton, Text } from '../../../components/ui';
import { useApiMutation } from '../../../api/query/useApiMutation';
import { queryKeys } from '../../../api/query/keys';
import { useCopy } from '../../../i18n/useCopy';
import { useAuth, useColors } from '../../../providers';
import { space } from '../../../theme/tokens';
import { useFirm } from '../hooks/FirmProvider';
import type { BillingSettings } from '../hooks/useBillingSettings';
import { type BillingRefusal, billingRefusal, partyBody, partyForm } from '../model/invoiceDocs';
import { ChipButton } from './FirmParts';
import { PartyFields } from './PartyFields';
import { RefusalLine } from './RefusalLine';

function IssuerForm({ settings }: Readonly<{ settings: BillingSettings }>) {
  const copyOf = useCopy();
  const colors = useColors();
  const { api } = useAuth();
  const [issuer, setIssuer] = useState(() => partyForm(settings.issuer));
  const [registered, setRegistered] = useState(settings.vatRegistered);
  const [reason, setReason] = useState(settings.noVatReason ?? '');
  const [refusal, setRefusal] = useState<BillingRefusal | null>(null);
  const [saved, setSaved] = useState(false);
  const save = useApiMutation<BillingSettings, BillingSettings>({
    mutationFn: (body) =>
      api.request<BillingSettings>('PUT', '/api/firm/v1/billing-settings', body),
    invalidates: [queryKeys.firmBilling.settings()],
    onSuccess: () => {
      setSaved(true);
    },
    onError: (error) => {
      setRefusal(billingRefusal(error));
    },
  });
  return (
    <View style={{ gap: space.sm }} testID="issuer-settings">
      <Text variant="answer" accessibilityRole="header" aria-level={2}>
        {copyOf('firm.bill.issuer')}
      </Text>
      <Text variant="caption" color={colors.textSecondary}>
        {copyOf('firm.bill.issuerNote')}
      </Text>
      <PartyFields id="issuer" value={issuer} onChange={setIssuer} />
      <Text>{copyOf('firm.bill.vatRegisteredQuestion')}</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
        {[true, false].map((value) => (
          <ChipButton
            key={String(value)}
            testID={`issuer-vat-${value ? 'yes' : 'no'}`}
            label={copyOf(value ? 'firm.bill.yes' : 'firm.bill.no')}
            selected={registered === value}
            onPress={() => {
              setRegistered(value);
            }}
          />
        ))}
      </View>
      {registered === false ? (
        <Field
          testID="issuer-no-vat-reason"
          label={copyOf('firm.bill.noVatReason')}
          hint={copyOf('firm.bill.noVatReasonHint')}
          value={reason}
          onChangeText={setReason}
        />
      ) : null}
      <PrimaryButton
        testID="issuer-save"
        label={copyOf('firm.bill.issuerSave')}
        loading={save.isPending}
        onPress={() => {
          setRefusal(null);
          setSaved(false);
          save.mutate({
            issuer: partyBody(issuer),
            ...(registered === undefined ? {} : { vatRegistered: registered }),
            noVatReason: registered === false ? reason.trim() : '',
          });
        }}
      />
      {saved ? (
        <View accessibilityLiveRegion="polite">
          <Text testID="issuer-saved">{copyOf('firm.bill.issuerSaved')}</Text>
        </View>
      ) : null}
      <RefusalLine refusal={refusal} testID="issuer-refused" />
    </View>
  );
}

/** The firm's details for its invoices (V50); billing-service lets only members who manage the firm change them. */
export function IssuerSettings({ settings }: Readonly<{ settings: BillingSettings }>) {
  const { me } = useFirm();
  return me.permissions?.includes('firm.manage') ? (
    <Card>
      <IssuerForm settings={settings} />
    </Card>
  ) : null;
}
