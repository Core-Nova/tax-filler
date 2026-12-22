import { View } from 'react-native';
import { Card, SecondaryButton, Text } from '../../../components/ui';
import { useColors } from '../../../providers';
import { space } from '../../../theme/tokens';
import type { PlannerItem, PlannerMember } from '../model/plannerTypes';
import { useCopy } from '../../../i18n/useCopy';
import { usePlannerWeek } from '../hooks/usePlannerWeek';
import type { MemberName } from '../model/jobReview';
import { loadPercent, overCapacity } from '../model/plannerWeek';

function ItemRow({
  item,
  others,
  onMove,
}: {
  item: PlannerItem;
  others: MemberName[];
  onMove: ((item: PlannerItem, memberId: string) => void) | null;
}) {
  const copyOf = useCopy();
  const colors = useColors();
  const hours = item.hoursLeft
    ? ` · ${copyOf('firm.planner.hoursLeft', { hours: item.hoursLeft })}`
    : '';
  return (
    <View style={{ gap: space.xs }} testID={`planner-item-${item.id}`}>
      <Text>
        {copyOf(`firm.planner.kind.${item.kind}`)}: {item.title}
        {item.due ? ` · ${item.due}` : ''}
        {hours}
      </Text>
      {onMove
        ? others.map((person) => (
            <SecondaryButton
              key={person.id}
              testID={`planner-move-${item.id}-${person.id}`}
              label={copyOf('firm.planner.moveTo', { name: person.name })}
              onPress={() => onMove(item, person.id)}
            />
          ))
        : null}
      {item.status ? <Text color={colors.textSecondary}>{item.status}</Text> : null}
    </View>
  );
}

function MemberBlock({
  member,
  name,
  people,
  onMove,
}: {
  member: PlannerMember;
  name: string;
  people: MemberName[];
  onMove: ((item: PlannerItem, memberId: string) => void) | null;
}) {
  const copyOf = useCopy();
  const colors = useColors();
  const percent = loadPercent(member);
  const over = overCapacity(member);
  const others = people.filter((person) => person.id !== member.memberId);
  return (
    <View style={{ gap: space.sm }} testID={`planner-member-${member.memberId}`}>
      <Text variant="title" accessibilityRole="header" aria-level={2}>
        {name}
      </Text>
      {/* a11y-ok: the percentage text carries the meaning, colour is extra */}
      <Text color={over ? colors.error : colors.textSecondary}>
        {copyOf('firm.planner.load', {
          planned: member.plannedHours,
          capacity: member.capacityHours,
          percent: percent === null ? '-' : String(percent),
        })}
        {over ? ` · ${copyOf('firm.planner.over')}` : ''}
      </Text>
      {member.items.length === 0 ? <Text>{copyOf('firm.planner.none')}</Text> : null}
      {member.items.map((item) => (
        <ItemRow key={item.id} item={item} others={others} onMove={onMove} />
      ))}
    </View>
  );
}

/**
 * The planner (AF36): one week at a time, every member's planned hours against their capacity and the jobs and tasks
 * due that week; a person who manages the firm hands one to a colleague. Hidden while the flag is off for the firm.
 */
export function PlannerCard({
  people,
  canMove,
  hiddenNote = false,
}: {
  people: MemberName[];
  canMove: boolean;
  /** On the planner's own page a week that cannot be read says so instead of leaving the page empty. */
  hiddenNote?: boolean;
}) {
  const copyOf = useCopy();
  const colors = useColors();
  const { week, state, note, step, move } = usePlannerWeek();
  if (state.status === 'hidden' && hiddenNote) {
    return (
      <Text testID="planner-off" color={colors.textSecondary}>
        {copyOf('firm.plannerPage.off')}
      </Text>
    );
  }
  if (state.status !== 'ready') return null;
  return (
    <Card>
      <View style={{ gap: space.md }} testID="planner-card">
        <Text variant="title" accessibilityRole="header" aria-level={2}>
          {copyOf('firm.planner.title')}
        </Text>
        <View style={{ flexDirection: 'row', gap: space.sm, alignItems: 'center' }}>
          <SecondaryButton
            testID="planner-prev"
            label={copyOf('firm.planner.prev')}
            onPress={() => step(-1)}
          />
          <Text testID="planner-week">{week}</Text>
          <SecondaryButton
            testID="planner-next"
            label={copyOf('firm.planner.next')}
            onPress={() => step(1)}
          />
        </View>
        {state.plan.members.map((member) => (
          <MemberBlock
            key={member.memberId}
            member={member}
            name={
              people.find((p) => p.id === member.memberId)?.name ?? copyOf('firm.planner.someone')
            }
            people={people}
            onMove={canMove ? move : null}
          />
        ))}
        {state.plan.unassigned.length > 0 ? (
          <View style={{ gap: space.sm }} testID="planner-unassigned">
            <Text variant="title" accessibilityRole="header" aria-level={2}>
              {copyOf('firm.planner.unassigned')}
            </Text>
            {state.plan.unassigned.map((item) => (
              <ItemRow key={item.id} item={item} others={people} onMove={canMove ? move : null} />
            ))}
          </View>
        ) : null}
        {note ? (
          <Text
            color={note === 'moved' ? colors.textSecondary : colors.error}
            accessibilityRole="alert"
          >
            {copyOf(note === 'moved' ? 'firm.planner.moved' : 'firm.planner.failed')}
          </Text>
        ) : null}
      </View>
    </Card>
  );
}
