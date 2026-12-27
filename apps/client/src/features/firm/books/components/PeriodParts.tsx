import { View } from 'react-native';
import { Text } from '../../../../components/ui';
import { formatDate } from '../../../../i18n/dates';
import { useCopy } from '../../../../i18n/useCopy';
import { useColors, useI18n } from '../../../../providers';
import { space } from '../../../../theme/tokens';
import { HistoryLines } from '../../accounting/components/HistoryLines';
import { ChipButton } from '../../components/FirmParts';
import { useDirectory } from '../../hooks/useDirectory';
import { Fact } from '../../accounting/components/Parts';
import { useBooksApi } from '../hooks/useBooks';
import { type Section as Place, isConfirmation, placeOf } from '../model/places';
import type { BookPeriod, ChecklistItem, PeriodKind } from '../model/types';

const STEPS = ['checked', 'approved', 'closed'] as const;

/** Who checked, approved, closed and filed the period, and why it was opened again. */
export function PeriodFacts({ period }: Readonly<{ period: BookPeriod }>) {
  const copyOf = useCopy();
  const { lang } = useI18n();
  const { memberName } = useDirectory();
  const { data } = period;
  return (
    <View style={{ gap: space.xs }}>
      {STEPS.map((name) => {
        const step = data[name];
        return step ? (
          <Fact
            key={name}
            label={copyOf(`firm.books.step.${name}`)}
            value={`${memberName(step.by)}, ${formatDate(step.at, lang)}`}
          />
        ) : null;
      })}
      {data.filed ? (
        <Fact
          label={copyOf('firm.books.step.filed')}
          value={`${data.filed.incomingNumber}, ${formatDate(data.filed.date, lang)}`}
        />
      ) : null}
      {data.reopenReason ? (
        <Fact label={copyOf('firm.books.step.reopened')} value={data.reopenReason} />
      ) : null}
    </View>
  );
}

function Point({ item, onGo }: Readonly<{ item: ChecklistItem; onGo: (section: Place) => void }>) {
  const copyOf = useCopy();
  const colors = useColors();
  const { lang } = useI18n();
  const { point, count, blocking } = item;
  const place = placeOf(point.key);
  const go = place ? copyOf(`firm.books.go.${place}`) : '';
  const text = count > 1 ? `${point.text[lang]} (${String(count)})` : point.text[lang];
  return (
    <View
      accessibilityRole="listitem"
      testID={`books-point-${point.key}`}
      style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.sm }}
    >
      <Text variant="label" color={blocking ? colors.error : colors.warning}>
        {copyOf(blocking ? 'firm.books.point.blocks' : 'firm.books.point.warns')}
      </Text>
      <Text style={{ flexShrink: 1 }}>{text}</Text>
      {place ? (
        <ChipButton
          testID={`books-point-go-${point.key}`}
          label={go}
          accessibilityLabel={`${go}: ${point.text[lang]}`}
          onPress={() => {
            onGo(place);
          }}
        />
      ) : null}
    </View>
  );
}

/** What stops the period and what only wants a look, each with a way to where it is dealt with. */
export function Checklist({
  items,
  onGo,
}: Readonly<{ items: ChecklistItem[]; onGo: (section: Place) => void }>) {
  const copyOf = useCopy();
  const shown = items
    .filter((item) => !isConfirmation(item.point.key))
    .sort((a, b) => Number(b.blocking) - Number(a.blocking));
  if (shown.length === 0) {
    return <Text testID="books-checklist-done">{copyOf('firm.books.checklist.done')}</Text>;
  }
  return (
    <View accessibilityRole="list" style={{ gap: space.sm }} testID="books-checklist">
      {shown.map((item) => (
        <Point key={item.point.key} item={item} onGo={onGo} />
      ))}
    </View>
  );
}

/** What happened to the period, the newest first. */
export function PeriodHistory({
  kind,
  period,
}: Readonly<{ kind: PeriodKind; period: BookPeriod }>) {
  const api = useBooksApi();
  const { memberName } = useDirectory();
  return (
    <HistoryLines
      scope="books"
      load={() => api.history(kind, period.id)}
      loadKey={`${period.id}:${String(period.version)}`}
      memberName={memberName}
    />
  );
}
