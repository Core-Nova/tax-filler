import type { WorkflowsView } from '@taxfiller/api-types';
import { View } from 'react-native';
import { Text } from '../../../components/ui';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import { useCopy } from '../../../i18n/useCopy';
import {
  DECISIONS,
  HANDOFFS,
  JOURNEYS,
  STAGES,
  kindsOfStage,
  textOf,
} from '../model/workflowGuide';
import { Section } from './FileParts';
import { WorkflowKindHow } from './WorkflowKindHow';
import { HandoffLine, RulesBody, kindName } from './WorkflowParts';

/**
 * The Workflows page on a phone (AF52): one read-only list, no tabs and no buttons. Every workflow with its statuses
 * explained, stage by stage, then the handoffs, the rules, the daily journeys and the decisions.
 */
export function WorkflowsPhoneList({ view }: { view: WorkflowsView }) {
  const copyOf = useCopy();
  const colors = useColors();
  const { lang } = useI18n();
  return (
    <View style={{ gap: space.md }} testID="wf-phone">
      <Text color={colors.textSecondary}>{copyOf('firm.wf.phoneNote')}</Text>
      {STAGES.map((stage) => (
        <Section
          key={stage.key}
          id={`wf-stage-${stage.key}`}
          title={copyOf(`firm.wf.stage.${stage.key}`)}
        >
          {kindsOfStage(stage.key, view.kinds).map((kind) => (
            <View key={kind.type} style={{ gap: space.xs }}>
              <Text variant="label" accessibilityRole="header" aria-level={3}>
                {kindName(kind.type, lang)}
              </Text>
              <WorkflowKindHow kind={kind} />
            </View>
          ))}
        </Section>
      ))}
      <Section id="wf-handoffs" title={copyOf('firm.wf.handoffs')}>
        {HANDOFFS.map((h, i) => (
          <HandoffLine key={i} handoff={h} index={i} rules={view.automations.rules} />
        ))}
      </Section>
      <Section
        id="wf-automations"
        title={copyOf('firm.wf.tab.automations')}
        note={copyOf('firm.wf.rulesNote')}
      >
        <RulesBody automations={view.automations} />
      </Section>
      {JOURNEYS.map((j) => (
        <Section
          key={j.key}
          id={`wf-journey-${j.key}`}
          title={textOf(j.role, lang)}
          note={textOf(j.summary, lang)}
        >
          {j.steps.map((s, i) => (
            <Text key={s.href + i} variant="caption">
              {`${i + 1}. ${textOf(s.title, lang)}: ${textOf(s.detail, lang)}`}
            </Text>
          ))}
        </Section>
      ))}
      <Section id="wf-decisions" title={copyOf('firm.wf.tab.decisions')}>
        {DECISIONS.map((d) => (
          <View key={d.key} testID={`wf-decision-${d.key}`}>
            <Text variant="answer">{textOf(d.title, lang)}</Text>
            <Text variant="caption">{textOf(d.why, lang)}</Text>
          </View>
        ))}
      </Section>
    </View>
  );
}
