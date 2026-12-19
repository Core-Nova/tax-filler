import type { RecordType, WorkflowKind, WorkflowsView } from '@taxfiller/api-types';
import { View } from 'react-native';
import { LinkButton, Text } from '../../../components/ui';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import { useCopy } from '../../../i18n/useCopy';
import {
  BUTTONS,
  DECISIONS,
  JOURNEYS,
  STAGES,
  guideOf,
  handoffsOf,
  kindsOfStage,
  rulesOfKind,
  textOf,
} from '../model/workflowGuide';
import { Section } from './FileParts';
import { WorkflowKindHow } from './WorkflowKindHow';
import { HANDOFF_INDEX, HandoffLine, RuleLine, kindName } from './WorkflowParts';

type Go = (href: string) => void;

/** Tab: a typical day per role, each step going to its screen. */
export function JourneysTab({ onGo }: { onGo: Go }) {
  const { lang } = useI18n();
  const colors = useColors();
  return (
    <View style={{ gap: space.md }}>
      {JOURNEYS.map((j) => (
        <Section
          key={j.key}
          id={`wf-journey-${j.key}`}
          title={textOf(j.role, lang)}
          note={textOf(j.summary, lang)}
        >
          {j.steps.map((step, i) => (
            <View key={step.href + i}>
              <LinkButton
                align="flex-start"
                testID={`wf-step-${j.key}-${i}`}
                label={`${i + 1}. ${textOf(step.title, lang)}`}
                onPress={() => onGo(step.href)}
              />
              <Text variant="caption" color={colors.textSecondary}>
                {textOf(step.detail, lang)}
              </Text>
            </View>
          ))}
        </Section>
      ))}
    </View>
  );
}

/** One workflow in full: its statuses explained, its handoffs, its rules and the screen it lives on. */
function KindCard({ kind, view, onGo }: { kind: WorkflowKind; view: WorkflowsView; onGo: Go }) {
  const copyOf = useCopy();
  const { lang } = useI18n();
  const guide = guideOf(kind.type);
  const handoffs = handoffsOf(kind.type);
  const rules = rulesOfKind(kind.type, view.automations.rules);
  return (
    <Section id={`wf-kind-${kind.type}`} title={kindName(kind.type, lang)}>
      <WorkflowKindHow kind={kind} />
      <Text variant="label" accessibilityRole="header" aria-level={3}>
        {copyOf('firm.wf.connections')}
      </Text>
      {handoffs.length === 0 ? <Text>{copyOf('firm.wf.noConnections')}</Text> : null}
      {handoffs.map((h) => (
        <HandoffLine
          key={HANDOFF_INDEX.get(h)}
          handoff={h}
          index={HANDOFF_INDEX.get(h) ?? 0}
          rules={view.automations.rules}
        />
      ))}
      {rules.length > 0 ? (
        <Text variant="label" accessibilityRole="header" aria-level={3}>
          {copyOf('firm.wf.rules')}
        </Text>
      ) : null}
      {rules.map((rule) => (
        <RuleLine key={rule.id} rule={rule} />
      ))}
      {guide ? (
        <LinkButton
          align="flex-start"
          testID={`wf-screen-${kind.type}`}
          label={copyOf('firm.wf.openScreen')}
          onPress={() => onGo(guide.screen)}
        />
      ) : null}
    </Section>
  );
}

/** Tab: every lifecycle as a chain of statuses, or one workflow in full when `kind` is chosen. */
export function LifecyclesTab({
  view,
  kind,
  onKind,
  onGo,
}: {
  view: WorkflowsView;
  kind: WorkflowKind | undefined;
  onKind: (type: RecordType | undefined) => void;
  onGo: Go;
}) {
  const copyOf = useCopy();
  const colors = useColors();
  const { lang } = useI18n();
  if (kind) {
    return (
      <View style={{ gap: space.md }}>
        <LinkButton
          align="flex-start"
          testID="wf-all-kinds"
          label={copyOf('firm.wf.allKinds')}
          onPress={() => onKind(undefined)}
        />
        <KindCard kind={kind} view={view} onGo={onGo} />
      </View>
    );
  }
  return (
    <View style={{ gap: space.md }}>
      <Text color={colors.textSecondary}>{copyOf('firm.wf.lifecyclesNote')}</Text>
      {STAGES.map((stage) => (
        <Section
          key={stage.key}
          id={`wf-life-${stage.key}`}
          title={copyOf(`firm.wf.stage.${stage.key}`)}
        >
          {kindsOfStage(stage.key, view.kinds).map((k) => (
            <View key={k.type} testID={`wf-chain-${k.type}`}>
              <LinkButton
                align="flex-start"
                testID={`wf-open-${k.type}`}
                label={kindName(k.type, lang)}
                onPress={() => onKind(k.type)}
              />
              <Text variant="caption">{k.statuses.map((s) => s.label ?? s.key).join(' → ')}</Text>
            </View>
          ))}
        </Section>
      ))}
    </View>
  );
}

/** Tab: what each button starts, per screen. */
export function ButtonsTab({ onGo }: { onGo: Go }) {
  const copyOf = useCopy();
  const { lang } = useI18n();
  return (
    <Section
      id="wf-buttons"
      title={copyOf('firm.wf.tab.buttons')}
      note={copyOf('firm.wf.buttonsNote')}
    >
      {BUTTONS.map((b, i) => (
        <View key={b.href + i} testID={`wf-buttons-${i}`}>
          <LinkButton
            align="flex-start"
            label={textOf(b.where, lang)}
            onPress={() => onGo(b.href)}
          />
          <Text variant="answer">{textOf(b.buttons, lang)}</Text>
          <Text variant="caption">{textOf(b.what, lang)}</Text>
        </View>
      ))}
    </Section>
  );
}

/** Tab: the design decisions, each with the screen where it shows. */
export function DecisionsTab({ onGo }: { onGo: Go }) {
  const copyOf = useCopy();
  const { lang } = useI18n();
  return (
    <Section
      id="wf-decisions"
      title={copyOf('firm.wf.tab.decisions')}
      note={copyOf('firm.wf.decisionsNote')}
    >
      {DECISIONS.map((d) => (
        <View key={d.key} testID={`wf-decision-${d.key}`}>
          <Text variant="answer">{textOf(d.title, lang)}</Text>
          <Text variant="caption">{textOf(d.why, lang)}</Text>
          <LinkButton
            align="flex-start"
            testID={`wf-see-${d.key}`}
            label={copyOf('firm.wf.seeIt')}
            accessibilityLabel={`${copyOf('firm.wf.seeIt')}: ${textOf(d.title, lang)}`}
            onPress={() => onGo(d.href)}
          />
        </View>
      ))}
    </Section>
  );
}
