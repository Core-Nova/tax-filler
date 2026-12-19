import type { WorkflowKind } from '@taxfiller/api-types';
import { View } from 'react-native';
import { Text } from '../../../components/ui';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import { useCopy } from '../../../i18n/useCopy';
import { guideOf, stageOf, textOf } from '../model/workflowGuide';

/**
 * What a record kind is and what each of its statuses means (AF52): the statuses as the server serves them, the
 * explanation from the workflow guide. The Workflows page and the record sheet's How it works tab both show this,
 * the sheet with the record's own status marked "now".
 */
export function WorkflowKindHow({ kind, current }: { kind: WorkflowKind; current?: string }) {
  const copyOf = useCopy();
  const colors = useColors();
  const { lang } = useI18n();
  const guide = guideOf(kind.type);
  const stage = stageOf(kind.type);
  return (
    <View style={{ gap: space.sm }} testID={`wf-how-${kind.type}`}>
      {guide ? <Text>{textOf(guide.what, lang)}</Text> : null}
      {stage ? (
        <Text variant="caption" color={colors.textSecondary}>
          {copyOf('firm.wf.how.stage', { stage: copyOf(`firm.wf.stage.${stage}`) })}
        </Text>
      ) : null}
      <Text variant="label" accessibilityRole="header" aria-level={3}>
        {copyOf('firm.wf.how.statuses')}
      </Text>
      {kind.statuses.map((status, i) => {
        const here = status.key === current;
        const meaning = guide?.statuses[status.key];
        return (
          <View key={status.key} testID={`wf-status-${kind.type}-${status.key}`}>
            <Text variant="answer">
              {`${i + 1}. ${status.label ?? status.key}${here ? ` (${copyOf('firm.wf.how.now')})` : ''}`}
            </Text>
            {meaning ? (
              <Text variant="caption" color={colors.textSecondary}>
                {textOf(meaning, lang)}
              </Text>
            ) : null}
          </View>
        );
      })}
    </View>
  );
}
