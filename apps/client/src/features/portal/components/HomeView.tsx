import { useRouter } from 'expo-router';
import type { ReactNode } from 'react';
import { ScrollView, View, useWindowDimensions } from 'react-native';
import { Area } from '../../../components/buttons';
import { Card, PrimaryButton, Text } from '../../../components/ui';
import { toHref } from '../../../platform';
import { useColors, useI18n } from '../../../providers';
import { breakpoints, space } from '../../../theme/tokens';
import { StatusChip } from '../../records/components/PanelParts';
import { useCopy } from '../../../i18n/useCopy';
import { ChipButton, PartialNote } from '../../firm/components/FirmParts';
import { formatDate } from '../../../i18n/dates';
import { homeParts, monthLabel, partialOf, targetOf, type TodoTarget } from '../model/todos';
import type { PortalHome, PortalTodo } from '../model/types';
import { ComingSoon } from './PortalParts';

interface Props {
  home: PortalHome;
  busy: string | null;
  onRetry: () => void;
  onPay: (todo: PortalTodo) => void;
  onUpload: () => void;
  onApprove: (todo: PortalTodo) => void;
  /** Window width; read from the device when not given (tests give it). */
  width?: number;
}

type TodoProps = Omit<Props, 'home' | 'onRetry' | 'width'> & {
  todo: PortalTodo;
  /** The one primary button of the home: the action of the task to do first (AF48). */
  primary?: boolean;
};

type Handlers = Pick<Props, 'onPay' | 'onUpload' | 'onApprove'>;

/** The handler of a to-do's target; the questionnaire (AF57) opens its own screen. */
function actionOf(
  target: Exclude<TodoTarget, 'later'>,
  h: Handlers,
  openQuestionnaire: () => void,
) {
  if (target === 'questionnaire') return openQuestionnaire;
  if (target === 'invoice') return h.onPay;
  return target === 'documents' ? h.onUpload : h.onApprove;
}

function TodoAction({ todo, busy, primary, onPay, onUpload, onApprove }: TodoProps) {
  const copyOf = useCopy();
  const router = useRouter();
  const target = targetOf(todo);
  if (target === 'later') return <ComingSoon name={todo.kind} />;
  const action = actionOf(target, { onPay, onUpload, onApprove }, () => {
    router.push(toHref('/portal/return/questionnaire'));
  });
  const common = {
    testID: `todo-action-${todo.id}`,
    label: copyOf(`portal.todo.action.${todo.kind}`),
    disabled: busy === todo.id,
    onPress: () => action(todo),
  };
  return primary ? <PrimaryButton {...common} /> : <ChipButton {...common} />;
}

function TodoCard({ todo, ...rest }: TodoProps) {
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

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <View style={{ gap: space.sm }} testID={id}>
      <Text variant="answer" accessibilityRole="header" aria-level={2}>
        {title}
      </Text>
      {children}
    </View>
  );
}

function LatestFromFirm({ home }: { home: PortalHome }) {
  const colors = useColors();
  const copyOf = useCopy();
  if (!home.latest) return null;
  return (
    <Section id="home-latest" title={copyOf('portal.home.latest')}>
      <Card>
        <Text color={colors.textSecondary}>{home.latest.preview}</Text>
      </Card>
    </Section>
  );
}

function FilingThisMonth({ home }: { home: PortalHome }) {
  const copyOf = useCopy();
  const { lang } = useI18n();
  if (!home.filing) return null;
  const month = monthLabel(home.filing.month, lang);
  return (
    <Section id="home-filing" title={copyOf('portal.home.filing')}>
      <Card>
        <Text>
          {copyOf('portal.home.filing.text', { month, count: String(home.filing.count) })}
        </Text>
      </Card>
    </Section>
  );
}

/** Left column: the one task to do first (or the empty state). */
function FirstColumn({ home, ...rest }: Omit<Props, 'onRetry' | 'width'>) {
  const copyOf = useCopy();
  const { first } = homeParts(home);
  if (!first) {
    return partialOf(home).length === 0 ? (
      <Text testID="home-empty">{copyOf('portal.home.empty')}</Text>
    ) : null;
  }
  return (
    <Section id="home-first" title={copyOf('portal.home.first')}>
      <Area name="portal-home-first">
        <TodoCard todo={first} primary {...rest} />
      </Area>
    </Section>
  );
}

/** Right column: what else waits, the latest from the firm and what the firm files this month. */
function RestColumn({ home, ...rest }: Omit<Props, 'onRetry' | 'width'>) {
  const copyOf = useCopy();
  const { waiting } = homeParts(home);
  return (
    <View style={{ gap: space.md }}>
      {waiting.length > 0 ? (
        <Section id="home-waiting" title={copyOf('portal.home.waiting')}>
          {waiting.map((todo) => (
            <TodoCard key={`${todo.kind}-${todo.id}`} todo={todo} {...rest} />
          ))}
        </Section>
      ) : null}
      <LatestFromFirm home={home} />
      <FilingThisMonth home={home} />
    </View>
  );
}

/**
 * Home: leads with one task ("Do this first"), then "Also waiting for you", the latest from the firm and what the
 * firm files this month, in the order the BFF decided. From the desktop width the first task sits left and the rest
 * right; on a phone everything is one column. A part that did not answer says so with "try again".
 */
export function HomeView({ home, onRetry, width, ...rest }: Props) {
  const device = useWindowDimensions().width;
  const wide = (width ?? device) >= breakpoints.desktop;
  return (
    <ScrollView
      testID="home-list"
      style={{ flex: 1 }}
      contentContainerStyle={{ gap: space.md, paddingBottom: space.xl }}
    >
      <View style={{ gap: space.sm }}>
        {partialOf(home).map((name) => (
          <PartialNote key={name} name={name} onRetry={onRetry} />
        ))}
      </View>
      <View
        testID={wide ? 'home-columns' : 'home-stack'}
        style={{ flexDirection: wide ? 'row' : 'column', gap: space.lg, alignItems: 'flex-start' }}
      >
        <View style={{ flex: 1, alignSelf: 'stretch', gap: space.md }}>
          <FirstColumn home={home} {...rest} />
        </View>
        <View style={{ flex: 1, alignSelf: 'stretch' }}>
          <RestColumn home={home} {...rest} />
        </View>
      </View>
    </ScrollView>
  );
}
