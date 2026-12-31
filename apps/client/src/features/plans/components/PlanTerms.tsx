import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { LinkButton, Text } from '../../../components/ui';
import { fill } from '../../../documents/logic';
import { useAuth, useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import { planTermsQuery } from '../api/planApi';
import type { PlanOffer } from '../model/plans';

/** The plan's own terms at the version sold now, read where they are ordered (not the general terms of service). */
export function PlanTerms({ offer }: Readonly<{ offer: PlanOffer }>) {
  const { t, lang } = useI18n();
  const colors = useColors();
  const { api } = useAuth();
  const [open, setOpen] = useState(false);
  const query = useQuery({
    ...planTermsQuery(api, offer.key, offer.termsVersion, lang),
    enabled: open,
  });
  return (
    <View style={{ gap: space.sm }}>
      <LinkButton
        testID="plan-checkout-terms"
        label={fill(t(open ? 'plans.checkout.termsHide' : 'plans.checkout.terms'), {
          version: offer.termsVersion,
        })}
        onPress={() => {
          setOpen((o) => !o);
        }}
        align="flex-start"
      />
      {open && query.isPending ? (
        <ActivityIndicator color={colors.brand} accessibilityLabel={t('common.loading')} />
      ) : null}
      {open && query.isError ? (
        <Text color={colors.error} accessibilityRole="alert" testID="plan-terms-error">
          {t('plans.checkout.termsFailed')}
        </Text>
      ) : null}
      {open && query.data ? <Text testID="plan-terms-text">{query.data.text}</Text> : null}
    </View>
  );
}
