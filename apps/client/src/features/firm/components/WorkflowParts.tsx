import type { RecordType, WorkflowRule, WorkflowsView } from '@taxfiller/api-types';
import { View } from 'react-native';
import { LinkButton, Text } from '../../../components/ui';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import { useCopy } from '../../../i18n/useCopy';
import {
  AUTOMATION_COMMANDS,
  AUTOMATION_EVENTS,
  HANDOFFS,
  type Handoff,
  STAGES,
  guideOf,
  kindsOfStage,
  textOf,
} from '../model/workflowGuide';
import { automatable, handoffRun } from '../model/workflows';
import { Section } from './FileParts';

/** The name of a workflow (record kind) in the member's language; the type itself when the guide has none. */
export function kindName(type: string, lang: string): string {
  const guide = guideOf(type);
  return guide ? textOf(guide.name, lang) : type;
}

/** The six stages with their workflows, each opening its lifecycle, and the handoffs between them. */
export function MapTab({
  view,
  onKind,
}: {
  view: WorkflowsView;
  onKind: (type: RecordType) => void;
}) {
  const copyOf = useCopy();
  const colors = useColors();
  const { lang } = useI18n();
  return (
    <View style={{ gap: space.md }}>
      <Text color={colors.textSecondary}>{copyOf('firm.wf.mapNote')}</Text>
      {STAGES.map((stage) => (
        <Section
          key={stage.key}
          id={`wf-stage-${stage.key}`}
          title={copyOf(`firm.wf.stage.${stage.key}`)}
        >
          {kindsOfStage(stage.key, view.kinds).map((kind) => (
            <LinkButton
              key={kind.type}
              align="flex-start"
              testID={`wf-node-${kind.type}`}
              label={`${kindName(kind.type, lang)} · ${copyOf('firm.wf.statusCount', { count: String(kind.statuses.length) })}`}
              onPress={() => onKind(kind.type)}
            />
          ))}
        </Section>
      ))}
      <Section
        id="wf-handoffs"
        title={copyOf('firm.wf.handoffs')}
        note={copyOf('firm.wf.handoffsNote', { count: String(automatable()) })}
      >
        {HANDOFFS.map((h, i) => (
          <HandoffLine key={i} handoff={h} index={i} rules={view.automations.rules} />
        ))}
      </Section>
    </View>
  );
}

/** Each handoff's place in HANDOFFS, so its test id is the same on the map and on a workflow. */
export const HANDOFF_INDEX = new Map<Handoff, number>(HANDOFFS.map((h, i) => [h, i]));

const RUN_LABEL = {
  ruleOn: 'firm.wf.byRuleOn',
  ruleOff: 'firm.wf.byRuleOff',
  people: 'firm.wf.byPeople',
};

/** One handoff: from, when, to, what happens and whether a rule of the firm runs it. */
export function HandoffLine({
  handoff,
  index,
  rules,
}: {
  handoff: Handoff;
  index: number;
  rules: WorkflowRule[];
}) {
  const copyOf = useCopy();
  const colors = useColors();
  const { lang } = useI18n();
  const run = handoffRun(handoff, rules);
  return (
    <View style={{ gap: 2 }} testID={`wf-handoff-${index}`}>
      <Text variant="answer">
        {`${kindName(handoff.from, lang)} → ${handoff.to.map((t) => kindName(t, lang)).join(', ')}`}
      </Text>
      <Text variant="caption">{copyOf('firm.wf.when', { text: textOf(handoff.when, lang) })}</Text>
      <Text variant="caption">{copyOf('firm.wf.then', { text: textOf(handoff.what, lang) })}</Text>
      <Text variant="caption" color={colors.textSecondary} testID={`wf-handoff-run-${index}`}>
        {copyOf(RUN_LABEL[run])}
      </Text>
    </View>
  );
}

/** One served rule: when, then, after how long, on or off, and the workflows it connects. */
export function RuleLine({ rule }: { rule: WorkflowRule }) {
  const copyOf = useCopy();
  const colors = useColors();
  const { lang } = useI18n();
  const event = AUTOMATION_EVENTS[rule.event];
  const command = AUTOMATION_COMMANDS[rule.command];
  const when = event ? textOf(event.text, lang) : rule.event;
  const after = rule.afterDays
    ? `, ${copyOf('firm.wf.afterDays', { days: String(rule.afterDays) })}`
    : '';
  return (
    <View style={{ gap: 2 }} testID={`wf-rule-${rule.id}`}>
      <Text variant="answer">{`${rule.name} (${copyOf(rule.on ? 'firm.wf.ruleOn' : 'firm.wf.ruleOff')})`}</Text>
      <Text variant="caption">{copyOf('firm.wf.when', { text: `${when}${after}` })}</Text>
      <Text variant="caption">
        {copyOf('firm.wf.then', { text: command ? textOf(command, lang) : rule.command })}
      </Text>
      {event ? (
        <Text variant="caption" color={colors.textSecondary}>
          {copyOf('firm.wf.connects', {
            list: event.kinds.map((k) => kindName(k, lang)).join(' → '),
          })}
        </Text>
      ) : null}
    </View>
  );
}

/** The firm's rules as served, or why they are not shown. */
export function RulesBody({ automations }: { automations: WorkflowsView['automations'] }) {
  const copyOf = useCopy();
  const colors = useColors();
  if (automations.access !== 'shown') {
    const key =
      automations.access === 'forbidden' ? 'firm.wf.rulesForbidden' : 'firm.wf.rulesUnavailable';
    return (
      <Text color={colors.textSecondary} testID={`wf-rules-${automations.access}`}>
        {copyOf(key)}
      </Text>
    );
  }
  if (automations.rules.length === 0) {
    return <Text testID="wf-rules-empty">{copyOf('firm.wf.rulesEmpty')}</Text>;
  }
  return (
    <>
      {automations.rules.map((rule) => (
        <RuleLine key={rule.id} rule={rule} />
      ))}
    </>
  );
}

/** Tab: the automations of the firm. */
export function AutomationsTab({ view }: { view: WorkflowsView }) {
  const copyOf = useCopy();
  return (
    <Section
      id="wf-automations"
      title={copyOf('firm.wf.tab.automations')}
      note={copyOf('firm.wf.rulesNote')}
    >
      <RulesBody automations={view.automations} />
    </Section>
  );
}
