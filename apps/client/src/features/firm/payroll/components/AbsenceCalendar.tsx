import { useMemo } from 'react';
import { ScrollView, View } from 'react-native';
import { Text } from '../../../../components/ui';
import { useCopy } from '../../../../i18n/useCopy';
import { useColors } from '../../../../providers';
import { size, stroke } from '../../../../theme/tokens';
import { Cell } from '../../accounting/components/TableParts';
import { type MonthDay, absenceOn, daysOf } from '../model/calendar';
import { nameOf } from '../model/names';
import type { Absence, Contract, ListedPerson, PayrollLayout } from '../model/types';
import { useCodeName } from './PayrollParts';

const NAME = 200;
const DAY = 32;

/** One day of one contract: the first letter of the kind on a day away, a dot on a day off; the whole of it is spoken. */
function DayCell({
  day,
  absence,
  name,
}: Readonly<{ day: MonthDay; absence: string | null; name: string }>) {
  const copyOf = useCopy();
  const colors = useColors();
  const off = day.off ? copyOf('firm.payroll.calendar.off') : '';
  const mark = day.off ? '·' : '';
  return (
    <View
      role="cell"
      aria-label={[`${name}, ${String(day.number)}`, absence ?? off].filter(Boolean).join(': ')}
      style={{
        width: DAY,
        alignItems: 'center',
        justifyContent: 'center',
        borderLeftWidth: stroke.hairline,
        borderColor: colors.border,
        ...(absence ? { backgroundColor: colors.brandTint } : {}),
        ...(!absence && day.off ? { backgroundColor: colors.surfaceMuted } : {}),
      }}
    >
      <Text variant="caption" color={absence ? colors.brand : colors.textSecondary}>
        {absence ? absence.slice(0, 1) : mark}
      </Text>
    </View>
  );
}

/** The month as a calendar on a wide screen: a row for each contract with an absence, a column for each day. */
export function AbsenceCalendar({
  month,
  absences,
  contracts,
  people,
  layout,
}: Readonly<{
  month: string;
  absences: Absence[];
  contracts: Contract[];
  people: ListedPerson[];
  layout: PayrollLayout | null;
}>) {
  const copyOf = useCopy();
  const colors = useColors();
  const codeName = useCodeName();
  const days = useMemo(() => daysOf(month, layout?.daysOff ?? []), [month, layout]);
  const away = contracts.filter((c) => absences.some((a) => a.data.contractId === c.id));
  if (away.length === 0) return null;
  const line = {
    flexDirection: 'row' as const,
    minHeight: size.minTapTarget,
    borderBottomWidth: stroke.hairline,
    borderColor: colors.border,
  };
  return (
    <ScrollView horizontal>
      <View
        role="table"
        aria-label={copyOf('firm.payroll.calendar.title')}
        testID="payroll-calendar"
      >
        <View role="row" style={line}>
          <Cell width={NAME} role="columnheader">
            <Text variant="caption">{copyOf('firm.payroll.absence.who')}</Text>
          </Cell>
          {days.map((d) => (
            <View
              key={d.day}
              role="columnheader"
              style={{ width: DAY, alignItems: 'center', justifyContent: 'center' }}
            >
              <Text variant="caption" color={d.off ? colors.textSecondary : colors.text}>
                {String(d.number)}
              </Text>
            </View>
          ))}
        </View>
        {away.map((c) => {
          const name = nameOf(people, c.data.personId);
          return (
            <View key={c.id} role="row" style={line} testID={`payroll-calendar-${c.id}`}>
              <Cell width={NAME}>
                <Text variant="caption">{name}</Text>
              </Cell>
              {days.map((d) => {
                const found = absenceOn(absences, c.id, d.day);
                return (
                  <DayCell
                    key={d.day}
                    day={d}
                    name={name}
                    absence={found ? codeName(layout?.absences, found.data.kind) : null}
                  />
                );
              })}
            </View>
          );
        })}
      </View>
    </ScrollView>
  );
}
