import { useQuery } from '@tanstack/react-query';
import { usePathname, useRouter } from 'expo-router';
import { View } from 'react-native';
import { LinkButton, Text } from '../../../components/ui';
import { toHref } from '../../../platform';
import { useAuth, useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import { firmAcceptancesQuery } from '../api/legalAcceptanceQueries';
import { useFirm } from '../hooks/FirmProvider';

/** The firm settings page that holds the documents and the way to accept them. */
const FIRM_TERMS_HREF = '/firm/settings/profile';

/**
 * V46: a firm with a missing acceptance. A partner gets the way to read and accept; anyone else a neutral line that a
 * partner has to. Nothing is blocked, and nothing shows while the read fails or nothing is missing.
 */
export function FirmTermsNotice() {
  const { api } = useAuth();
  const { me } = useFirm();
  const { t } = useI18n();
  const colors = useColors();
  const router = useRouter();
  const pathname = usePathname();
  const query = useQuery(firmAcceptancesQuery(api));
  if (!query.data?.requiresAcceptance) return null;
  const partner = me.roles.includes('partner');
  if (partner && pathname === FIRM_TERMS_HREF) return null;
  return (
    <View
      testID="firm-terms-notice"
      role="status"
      style={{
        flexDirection: 'row',
        flexWrap: 'wrap',
        alignItems: 'center',
        gap: space.md,
        paddingHorizontal: space.lg,
        paddingVertical: space.sm,
        backgroundColor: colors.brandTint,
      }}
    >
      <Text style={{ flexShrink: 1 }}>
        {t(partner ? 'firm.terms.notice.partner' : 'firm.terms.notice.member')}
      </Text>
      {partner ? (
        <LinkButton
          testID="firm-terms-open"
          label={t('firm.terms.notice.open')}
          onPress={() => {
            router.push(toHref(FIRM_TERMS_HREF));
          }}
        />
      ) : null}
    </View>
  );
}
