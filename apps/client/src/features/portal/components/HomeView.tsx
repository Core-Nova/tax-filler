import { FlatList, View } from 'react-native';
import { Card, Text } from '../../../components/ui';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import { StatusChip } from '../../records/components/PanelParts';
import { useCopy } from '../../firm/hooks/useCopy';
import { ChipButton, PartialNote } from '../../firm/components/FirmParts';
import { formatDate } from '../../firm/model/dates';
import { partialOf, sortedTodos, targetOf } from '../model/todos';
import type { PortalHome, PortalTodo } from '../model/types';
import { ComingSoon } from './PortalParts';

interface Props {
  home: PortalHome;
  busy: string | null;
  onRetry: () => void;
  onPay: (todo: PortalTodo) => void;
  onUpload: () => void;
  onApprove: (todo: PortalTodo) => void;
}

function TodoAction({
  todo,
  busy,
  onPay,
  onUpload,
  onApprove,
}: Omit<Props, 'home' | 'onRetry'> & { todo: PortalTodo }) {
  const copyOf = useCopy();
  const target = targetOf(todo);
  if (target === 'later') return <ComingSoon name={todo.kind} />;
  const action = target === 'invoice' ? onPay : target === 'documents' ? onUpload : onApprove;
  return (
    <ChipButton
      testID={`todo-action-${todo.id}`}
      label={copyOf(`portal.todo.action.${todo.kind}`)}
      disabled={busy === todo.id}
      onPress={() => action(todo)}
    />
  );
}

function TodoCard({ todo, ...rest }: Omit<Props, 'home' | 'onRetry'> & { todo: PortalTodo }) {
  const colors = useColors();
  const copyOf = useCopy();
  const { lang } = useI18n();
  return (
    <Card>
      <View style={{ gap: space.xs }} testID={`todo-${todo.id}`}>
        <Text variant="caption" color={colors.textSecondary}>
          {copyOf(`portal.todo.kind.${todo.kind}`)}
        </Text>
        <Text variant="answer">{todo.title}</Text>
        {todo.due ? (
          <Text variant="caption" color={colors.textSecondary}>
            {copyOf('portal.todo.due', { date: formatDate(todo.due, lang) })}
          </Text>
        ) : null}
        {todo.status ? (
          <StatusChip
            status={{
              key: todo.status.key,
              label: todo.status.label ?? todo.status.key,
              tone: todo.status.tone,
            }}
          />
        ) : null}
        <TodoAction todo={todo} {...rest} />
      </View>
    </Card>
  );
}

/** Home: what the firm waits for, nearest date first; a part that did not answer says so with "try again". */
export function HomeView({ home, onRetry, ...rest }: Props) {
  const copyOf = useCopy();
  const todos = sortedTodos(home);
  return (
    <FlatList
      testID="home-list"
      style={{ flex: 1 }}
      contentContainerStyle={{ gap: space.md, paddingBottom: space.xl }}
      data={todos}
      keyExtractor={(todo) => `${todo.kind}-${todo.id}`}
      ListHeaderComponent={
        <View style={{ gap: space.sm }}>
          {partialOf(home).map((name) => (
            <PartialNote key={name} name={name} onRetry={onRetry} />
          ))}
        </View>
      }
      ListEmptyComponent={
        partialOf(home).length === 0 ? (
          <Text testID="home-empty">{copyOf('portal.home.empty')}</Text>
        ) : undefined
      }
      renderItem={({ item }) => <TodoCard todo={item} {...rest} />}
    />
  );
}
