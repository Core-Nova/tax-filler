import { type Href, useRouter } from 'expo-router';
import { View } from 'react-native';
import { Card, PrimaryButton, Text } from '../../../components/ui';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import { useCopy } from '../../firm/hooks/useCopy';
import { useLoad } from '../../firm/hooks/useLoad';
import { formatDate, formatTime } from '../../firm/model/dates';
import { usePortal } from '../../portal/hooks/PortalProvider';
import { useBookingApi } from '../api/bookingApi';

/**
 * The portal Home's "Book a meeting" card (AF17): the next booking and the way to the booking page. It is not shown
 * while the firm does not offer booking (the flags are off: the read answers 404) or the read fails.
 */
export function BookingHomeCard() {
  const api = useBookingApi();
  const { client } = usePortal();
  const router = useRouter();
  const copyOf = useCopy();
  const colors = useColors();
  const { lang } = useI18n();
  const { state } = useLoad(() => api.mine(client), client ?? '');
  if (state.status !== 'ready') return null;
  const next = state.data.items[0];
  return (
    <Card>
      <View style={{ gap: space.sm }} testID="booking-home">
        <Text variant="answer">{copyOf('portal.booking.title')}</Text>
        {next ? (
          <Text color={colors.textSecondary} testID="booking-home-next">
            {copyOf('portal.booking.next', {
              date: `${formatDate(next.start, lang)} ${formatTime(next.start)}`,
            })}
          </Text>
        ) : null}
        <PrimaryButton
          testID="booking-home-open"
          label={copyOf('portal.booking.open')}
          onPress={() => router.push('/portal/booking' as Href)}
        />
      </View>
    </Card>
  );
}
