import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { useLoad } from '../../../../api/query/useLoad';
import { SecondaryButton, Tap, Text } from '../../../../components/ui';
import { formatDate, sofiaDay } from '../../../../i18n/dates';
import { useCopy } from '../../../../i18n/useCopy';
import { useColors, useI18n } from '../../../../providers';
import { space, stroke } from '../../../../theme/tokens';
import { MonthSwitch } from '../../accounting/components/FirmMonth';
import { monthLabel, yearOfMonth } from '../../accounting/model/months';
import { useIsPhone } from '../../components/AreaTabs';
import { Section } from '../../components/FileParts';
import { LoadGate } from '../../components/FirmParts';
import { useFirm } from '../../hooks/FirmProvider';
import { useLayout, usePayrollApi } from '../hooks/usePayroll';
import { canWritePayroll } from '../model/access';
import { nameOf } from '../model/names';
import type { Absence, CivilPayment, Contract, ListedPerson, PayrollLayout } from '../model/types';
import { AbsenceCalendar } from './AbsenceCalendar';
import { AbsenceForm } from './AbsenceForm';
import { CivilForm } from './CivilForm';
import { CutNote, useCodeName, useMoney } from './PayrollParts';

/** One line of a list that opens its form; a member who only reads sees it as text. */
function RecordLine({
  testID,
  title,
  detail,
  onOpen,
}: Readonly<{ testID: string; title: string; detail: string; onOpen: (() => void) | null }>) {
  const colors = useColors();
  const style = {
    paddingVertical: space.sm,
    borderTopWidth: stroke.hairline,
    borderColor: colors.border,
  };
  const text = (
    <>
      <Text variant="label" color={onOpen ? colors.brand : colors.text}>{`${title} `}</Text>
      <Text variant="caption">{detail}</Text>
    </>
  );
  if (!onOpen) {
    return (
      <View testID={testID} style={style}>
        {text}
      </View>
    );
  }
  return (
    <Tap testID={testID} accessibilityRole="button" onPress={onOpen} style={style}>
      {text}
    </Tap>
  );
}

interface MonthProps {
  entityId: string;
  month: string;
  people: ListedPerson[];
  layout: PayrollLayout | null;
}

function AbsenceList({
  absences,
  contracts,
  people,
  layout,
  onOpen,
}: Readonly<
  Omit<MonthProps, 'entityId' | 'month'> & {
    absences: Absence[];
    contracts: Contract[];
    onOpen: ((absence: Absence) => void) | null;
  }
>) {
  const copyOf = useCopy();
  const { lang } = useI18n();
  const codeName = useCodeName();
  if (absences.length === 0) {
    return <Text testID="payroll-absences-empty">{copyOf('firm.payroll.absences.empty')}</Text>;
  }
  return (
    <View testID="payroll-absences-list">
      {absences.map((absence) => {
        const { data } = absence;
        const personId = contracts.find((c) => c.id === data.contractId)?.data.personId ?? '';
        const kind = codeName(layout?.absences, data.kind);
        const days = copyOf('firm.vat.profile.between', {
          from: formatDate(data.from, lang),
          to: formatDate(data.to, lang),
        });
        return (
          <RecordLine
            key={absence.id}
            testID={`payroll-absence-${absence.id}`}
            title={nameOf(people, personId)}
            detail={[
              kind,
              days,
              data.continuation ? copyOf('firm.payroll.absence.continuation') : '',
            ]
              .filter(Boolean)
              .join(' · ')}
            onOpen={
              onOpen
                ? () => {
                    onOpen(absence);
                  }
                : null
            }
          />
        );
      })}
    </View>
  );
}

/** The open record of a list: one, null for a new one, undefined while none is open. */
type OpenOne<T> = T | null | undefined;

function AbsencesCard({ entityId, month, people, layout }: Readonly<MonthProps>) {
  const api = usePayrollApi();
  const copyOf = useCopy();
  const phone = useIsPhone();
  const { me } = useFirm();
  const write = canWritePayroll(me);
  const { state, reload } = useLoad(async () => {
    const [absences, contracts] = await Promise.all([
      api.absences(entityId, month),
      api.contracts({ entity: entityId, month }),
    ]);
    return { absences, contracts };
  }, `${entityId}:${month}`);
  const [open, setOpen] = useState<OpenOne<Absence>>(undefined);
  const saved = useCallback(
    (stay: boolean) => {
      if (!stay) setOpen(undefined);
      reload();
    },
    [reload],
  );
  return (
    <Section
      id="payroll-absences"
      title={copyOf('firm.payroll.absences.title', { month: monthLabel(month) })}
      note={copyOf('firm.payroll.absences.note')}
    >
      <LoadGate load={state} onRetry={reload}>
        {({ absences, contracts }) => {
          const shared = { people, layout, contracts: contracts.items };
          if (open !== undefined) {
            return (
              <AbsenceForm
                key={open ? `${open.id}:${String(open.version)}` : 'new'}
                {...shared}
                absence={open}
                onSaved={saved}
                onClose={() => {
                  setOpen(undefined);
                }}
              />
            );
          }
          return (
            <View style={{ gap: space.md }}>
              {phone ? null : (
                <AbsenceCalendar {...shared} month={month} absences={absences.items} />
              )}
              <AbsenceList {...shared} absences={absences.items} onOpen={write ? setOpen : null} />
              <CutNote cut={absences.truncated || contracts.truncated} />
              {write && contracts.items.length > 0 ? (
                <SecondaryButton
                  testID="payroll-absence-add"
                  label={copyOf('firm.payroll.absences.add')}
                  onPress={() => {
                    setOpen(null);
                  }}
                />
              ) : null}
            </View>
          );
        }}
      </LoadGate>
    </Section>
  );
}

function CivilCard({ entityId, month, people, layout }: Readonly<MonthProps>) {
  const api = usePayrollApi();
  const copyOf = useCopy();
  const { me } = useFirm();
  const { lang } = useI18n();
  const codeName = useCodeName();
  const money = useMoney(layout?.currency ?? '');
  const write = canWritePayroll(me);
  const { state, reload } = useLoad(
    () => api.civilPayments(entityId, month),
    `${entityId}:${month}`,
  );
  const [open, setOpen] = useState<OpenOne<CivilPayment>>(undefined);
  const saved = useCallback(() => {
    setOpen(undefined);
    reload();
  }, [reload]);
  return (
    <Section
      id="payroll-civil"
      title={copyOf('firm.payroll.civil.title', { month: monthLabel(month) })}
      note={copyOf('firm.payroll.civil.note')}
    >
      <LoadGate load={state} onRetry={reload}>
        {({ items, truncated }) =>
          open === undefined ? (
            <View style={{ gap: space.md }}>
              {items.length === 0 ? (
                <Text testID="payroll-civil-empty">{copyOf('firm.payroll.civil.empty')}</Text>
              ) : null}
              {items.map((p) => (
                <RecordLine
                  key={p.id}
                  testID={`payroll-civil-${p.id}`}
                  title={nameOf(people, p.data.personId)}
                  detail={[
                    money(p.data.amount),
                    codeName(layout?.civilKinds, p.data.kind),
                    copyOf('firm.payroll.civil.paid', { date: formatDate(p.data.paidOn, lang) }),
                  ].join(' · ')}
                  onOpen={
                    write
                      ? () => {
                          setOpen(p);
                        }
                      : null
                  }
                />
              ))}
              <CutNote cut={truncated} />
              {write && people.length > 0 ? (
                <SecondaryButton
                  testID="payroll-civil-add"
                  label={copyOf('firm.payroll.civil.add')}
                  onPress={() => {
                    setOpen(null);
                  }}
                />
              ) : null}
            </View>
          ) : (
            <CivilForm
              key={open ? `${open.id}:${String(open.version)}` : 'new'}
              payment={open}
              people={people}
              layout={layout}
              onSaved={saved}
              onClose={() => {
                setOpen(undefined);
              }}
            />
          )
        }
      </LoadGate>
    </Section>
  );
}

/** What happened in one month of an employer: absences and payments under civil contracts, for the month chosen here. */
export function MonthRecords({
  entityId,
  people,
}: Readonly<{ entityId: string; people: ListedPerson[] }>) {
  const [month, setMonth] = useState(() => sofiaDay(new Date()).slice(0, 7));
  const layout = useLayout(yearOfMonth(month));
  const shared = { entityId, month, people, layout };
  return (
    <>
      <MonthSwitch scope="payroll" month={month} onMonth={setMonth}>
        <Text variant="answer" testID="payroll-records-month">
          {monthLabel(month)}
        </Text>
      </MonthSwitch>
      <AbsencesCard key={`absences:${month}`} {...shared} />
      <CivilCard key={`civil:${month}`} {...shared} />
    </>
  );
}
