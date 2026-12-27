import { useCallback, useState } from 'react';
import { View } from 'react-native';
import type { Load } from '../../../../api/query/useLoad';
import { SecondaryButton, Tap, Text } from '../../../../components/ui';
import { useCopy } from '../../../../i18n/useCopy';
import { useColors } from '../../../../providers';
import { space, stroke } from '../../../../theme/tokens';
import { useShown } from '../../accounting/components/SimpleTable';
import { Section } from '../../components/FileParts';
import { ChipButton, LoadGate } from '../../components/FirmParts';
import { useFirm } from '../../hooks/FirmProvider';
import { canWritePayroll } from '../model/access';
import { fullName } from '../model/names';
import type { ListedPerson, PayrollLayout, Person } from '../model/types';
import { CutNote, Hint } from './PayrollParts';
import { PersonForm } from './PersonForm';
import { PersonPanel } from './PersonPanel';

export interface People {
  items: ListedPerson[];
  truncated: boolean;
}

function PersonRow({ person, onOpen }: Readonly<{ person: ListedPerson; onOpen: () => void }>) {
  const copyOf = useCopy();
  const colors = useColors();
  return (
    <Tap
      testID={`payroll-person-${person.id}`}
      accessibilityRole="button"
      onPress={onOpen}
      style={{
        paddingVertical: space.sm,
        borderTopWidth: stroke.hairline,
        borderColor: colors.border,
      }}
    >
      <Text variant="label" color={colors.brand}>{`${fullName(person.data)} `}</Text>
      {person.status.key === 'archived' ? (
        <Text variant="caption" color={colors.textSecondary}>
          {copyOf('firm.payroll.people.archived')}
        </Text>
      ) : null}
    </Tap>
  );
}

function PeopleList({
  people,
  onOpen,
  onAdd,
}: Readonly<{ people: People; onOpen: (id: string) => void; onAdd: () => void }>) {
  const copyOf = useCopy();
  const { me } = useFirm();
  const [archived, setArchived] = useState(false);
  const active = people.items.filter((p) => p.status.key !== 'archived');
  const { shown, more } = useShown(archived ? people.items : active, 'payroll-people-more');
  return (
    <View style={{ gap: space.md }}>
      {shown.length === 0 ? (
        <Text testID="payroll-people-empty">{copyOf('firm.payroll.people.empty')}</Text>
      ) : (
        <View testID="payroll-people-list">
          {shown.map((p) => (
            <PersonRow
              key={p.id}
              person={p}
              onOpen={() => {
                onOpen(p.id);
              }}
            />
          ))}
        </View>
      )}
      {more}
      <CutNote cut={people.truncated} />
      {active.length < people.items.length ? (
        <ChipButton
          testID="payroll-people-archived"
          label={copyOf('firm.payroll.people.showArchived')}
          selected={archived}
          onPress={() => {
            setArchived((now) => !now);
          }}
        />
      ) : null}
      {canWritePayroll(me) ? (
        <SecondaryButton
          testID="payroll-person-add"
          label={copyOf('firm.payroll.people.add')}
          onPress={onAdd}
        />
      ) : (
        <Hint testID="payroll-read-only">{copyOf('firm.payroll.move.blocked.write')}</Hint>
      )}
    </View>
  );
}

/** What is open in the card: the list, the form of a new person, or a person (just added: goes on with the contract). */
type Open = { at: 'list' } | { at: 'new' } | { at: 'person'; id: string; added: boolean };

/** The people of an employer. A new one is entered in steps: the person first, then the contract. */
export function PeopleCard({
  entityId,
  load,
  layout,
  onReload,
}: Readonly<{
  entityId: string;
  load: Load<People>;
  layout: PayrollLayout | null;
  onReload: () => void;
}>) {
  const copyOf = useCopy();
  const [open, setOpen] = useState<Open>({ at: 'list' });
  const list = useCallback(() => {
    setOpen({ at: 'list' });
  }, []);
  const added = useCallback(
    (person: Person) => {
      onReload();
      setOpen({ at: 'person', id: person.id, added: true });
    },
    [onReload],
  );
  return (
    <Section
      id="payroll-people"
      title={copyOf(open.at === 'new' ? 'firm.payroll.people.new' : 'firm.payroll.people.title')}
      note={open.at === 'list' ? copyOf('firm.payroll.people.note') : undefined}
    >
      {open.at === 'new' ? (
        <PersonForm entityId={entityId} person={null} onSaved={added} onCancel={list} />
      ) : null}
      {open.at === 'person' ? (
        <PersonPanel
          key={open.id}
          entityId={entityId}
          personId={open.id}
          layout={layout}
          startNew={open.added}
          onBack={list}
          onChanged={onReload}
        />
      ) : null}
      {open.at === 'list' ? (
        <LoadGate load={load} onRetry={onReload}>
          {(people) => (
            <PeopleList
              people={people}
              onOpen={(id) => {
                setOpen({ at: 'person', id, added: false });
              }}
              onAdd={() => {
                setOpen({ at: 'new' });
              }}
            />
          )}
        </LoadGate>
      ) : null}
    </Section>
  );
}
