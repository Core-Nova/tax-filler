import { useCallback, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { Card, Field, PrimaryButton, SecondaryButton, Text } from '../../../components/ui';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import { ChipButton, FirmFrame, PartialNote } from '../../firm/components/FirmParts';
import { useCopy } from '../../firm/hooks/useCopy';
import { formatDate, formatTime, weekdayName } from '../../firm/model/dates';
import { usePortalBooking } from '../hooks/usePortalBooking';
import {
  type Booking,
  type BookingSlot,
  type BookingSlots,
  sharesStart,
  slotDays,
} from '../model/booking';

type Chosen = { slot: BookingSlot; moving: Booking | null };

function MyBooking({
  booking,
  busy,
  onCancel,
  onMove,
}: {
  booking: Booking;
  busy: boolean;
  onCancel: () => void;
  onMove: () => void;
}) {
  const copyOf = useCopy();
  const { lang } = useI18n();
  const colors = useColors();
  const when = `${formatDate(booking.start, lang)} ${formatTime(booking.start)}-${formatTime(booking.end)}`;
  return (
    <Card>
      <View style={{ gap: space.sm }} testID={`booking-${booking.id}`}>
        <Text variant="answer">{when}</Text>
        {booking.canChange ? (
          <Text variant="caption" color={colors.textSecondary}>
            {copyOf('portal.booking.changeUntil', {
              date: `${formatDate(booking.changeUntil, lang)} ${formatTime(booking.changeUntil)}`,
            })}
          </Text>
        ) : (
          <Text
            variant="caption"
            color={colors.textSecondary}
            testID={`booking-late-${booking.id}`}
          >
            {copyOf('portal.booking.tooLate')}
          </Text>
        )}
        {booking.canChange ? (
          <View style={{ flexDirection: 'row', gap: space.sm, flexWrap: 'wrap' }}>
            <SecondaryButton
              testID={`booking-move-${booking.id}`}
              label={copyOf('portal.booking.move')}
              onPress={() => !busy && onMove()}
            />
            <SecondaryButton
              testID={`booking-cancel-${booking.id}`}
              label={copyOf('portal.booking.cancel')}
              onPress={() => !busy && onCancel()}
            />
          </View>
        ) : null}
      </View>
    </Card>
  );
}

function Picker({ data, onPick }: { data: BookingSlots; onPick: (slot: BookingSlot) => void }) {
  const copyOf = useCopy();
  const { lang } = useI18n();
  const colors = useColors();
  const { days, more } = slotDays(data.slots);
  if (days.length === 0) {
    return (
      <Text testID="booking-empty">
        {copyOf('portal.booking.empty', { weeks: String(data.settings.horizonWeeks) })}
      </Text>
    );
  }
  return (
    <View style={{ gap: space.md }} testID="booking-slots">
      {days.map((day) => (
        <View key={day.day} style={{ gap: space.xs }} testID={`booking-day-${day.day}`}>
          <Text variant="answer" accessibilityRole="header" aria-level={2}>
            {weekdayName(day.day, lang)} {formatDate(day.day, lang)}
          </Text>
          <View style={{ flexDirection: 'row', gap: space.sm, flexWrap: 'wrap' }}>
            {day.slots.map((slot) => {
              const time = formatTime(slot.start);
              const role = sharesStart(slot, day.slots)
                ? ` (${copyOf(`portal.booking.role.${slot.role}`)})`
                : '';
              return (
                <ChipButton
                  key={`${slot.start}-${slot.memberId}`}
                  testID={`slot-${slot.start}-${slot.memberId}`}
                  label={`${time}${role}`}
                  accessibilityLabel={`${formatDate(slot.start, lang)} ${time}${role}`}
                  onPress={() => onPick(slot)}
                />
              );
            })}
          </View>
        </View>
      ))}
      {more > 0 ? (
        <Text variant="caption" color={colors.textSecondary}>
          {copyOf('portal.booking.more')}
        </Text>
      ) : null}
    </View>
  );
}

function Confirm({
  chosen,
  busy,
  onConfirm,
  onBack,
}: {
  chosen: Chosen;
  busy: boolean;
  onConfirm: (topic: string) => void;
  onBack: () => void;
}) {
  const copyOf = useCopy();
  const { lang } = useI18n();
  const [topic, setTopic] = useState('');
  const { slot, moving } = chosen;
  return (
    <Card>
      <View style={{ gap: space.md }} testID="booking-confirm">
        <Text variant="title" accessibilityRole="header" aria-level={2}>
          {copyOf(moving ? 'portal.booking.confirmMove' : 'portal.booking.confirm')}
        </Text>
        <Text variant="answer">
          {formatDate(slot.start, lang)} {formatTime(slot.start)}-{formatTime(slot.end)}
        </Text>
        {moving ? null : (
          <Field
            testID="booking-topic"
            label={copyOf('portal.booking.topic')}
            value={topic}
            maxLength={80}
            onChangeText={setTopic}
          />
        )}
        <PrimaryButton
          testID="booking-confirm-yes"
          label={copyOf(moving ? 'portal.booking.moveYes' : 'portal.booking.bookYes')}
          disabled={busy}
          onPress={() => onConfirm(topic)}
        />
        <SecondaryButton
          testID="booking-confirm-back"
          label={copyOf('portal.booking.back')}
          onPress={onBack}
        />
      </View>
    </Card>
  );
}

/**
 * The portal page "Book a meeting" (AF17): the contact's own bookings (move or cancel until the firm's window closes) and the
 * free slots of the client's team by day. A slot opens a confirmation (with an optional topic); the invitation comes by mail.
 */
export function PortalBookingScreen() {
  const copyOf = useCopy();
  const colors = useColors();
  const booking = usePortalBooking();
  const [chosen, setChosen] = useState<Chosen | null>(null);
  const [moving, setMoving] = useState<Booking | null>(null);

  const confirm = useCallback(
    async (topic: string) => {
      if (!chosen) return;
      const slot = { memberId: chosen.slot.memberId, start: chosen.slot.start };
      const done = chosen.moving
        ? await booking.reschedule(chosen.moving.id, slot)
        : await booking.book(slot, topic);
      // a refused slot goes back to the list (it has been read again), a done one ends the move
      setChosen(null);
      if (done) setMoving(null);
    },
    [chosen, booking],
  );

  return (
    <FirmFrame title={copyOf('portal.booking.title')}>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ gap: space.md, paddingBottom: space.xl }}
      >
        {booking.unavailable ? (
          <Text testID="booking-unavailable">{copyOf('portal.booking.unavailable')}</Text>
        ) : (
          <>
            {booking.problem ? (
              <Text color={colors.error} accessibilityRole="alert" testID="booking-problem">
                {copyOf(booking.problem)}
              </Text>
            ) : null}
            {booking.mine.status === 'ready' && booking.mine.data.items.length > 0 ? (
              <View style={{ gap: space.sm }} testID="booking-mine">
                <Text variant="answer" accessibilityRole="header" aria-level={2}>
                  {copyOf('portal.booking.mine')}
                </Text>
                {booking.mine.data.items.map((item) => (
                  <MyBooking
                    key={item.id}
                    booking={item}
                    busy={booking.busy}
                    onCancel={() => void booking.cancel(item.id)}
                    onMove={() => setMoving(item)}
                  />
                ))}
              </View>
            ) : null}
            {chosen ? (
              <Confirm
                chosen={chosen}
                busy={booking.busy}
                onConfirm={(topic) => void confirm(topic)}
                onBack={() => setChosen(null)}
              />
            ) : booking.slots.status === 'ready' ? (
              <View style={{ gap: space.sm }}>
                <Text variant="caption" color={colors.textSecondary}>
                  {copyOf('portal.booking.note', {
                    hours: String(booking.slots.data.settings.cancelHours),
                  })}
                </Text>
                {moving ? (
                  <View style={{ gap: space.sm }} testID="booking-moving">
                    <Text variant="answer">{copyOf('portal.booking.choosingNew')}</Text>
                    <SecondaryButton
                      testID="booking-moving-stop"
                      label={copyOf('portal.booking.keep')}
                      onPress={() => setMoving(null)}
                    />
                  </View>
                ) : null}
                <Picker data={booking.slots.data} onPick={(slot) => setChosen({ slot, moving })} />
              </View>
            ) : booking.slots.status === 'error' ? (
              <PartialNote name="booking" onRetry={booking.reload} />
            ) : null}
          </>
        )}
      </ScrollView>
    </FirmFrame>
  );
}
