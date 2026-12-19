import type { FirmRenderedTemplate } from '@taxfiller/api-types';
import { View } from 'react-native';
import { Field, PrimaryButton, Text } from '../../../components/ui';
import { useColors } from '../../../providers';
import { space } from '../../../theme/tokens';
import { useCopy } from '../../../i18n/useCopy';
import { useTemplateUseFlow } from '../hooks/useTemplateUseFlow';
import { Section } from './FileParts';
import { ChipButton } from './FirmParts';

function Result({ rendered }: { rendered: FirmRenderedTemplate }) {
  const colors = useColors();
  const copyOf = useCopy();
  return (
    <View style={{ gap: space.xs }} testID="use-preview">
      {rendered.subject ? <Text testID="use-preview-subject">{rendered.subject}</Text> : null}
      {rendered.body ? <Text testID="use-preview-body">{rendered.body}</Text> : null}
      {rendered.items.map((line, index) => (
        <Text key={index}>{`• ${line}`}</Text>
      ))}
      {rendered.missing.length > 0 ? (
        <Text variant="caption" color={colors.textSecondary} testID="use-missing">
          {copyOf('firm.tplib.missing', {
            names: rendered.missing.map((k) => `{${k}}`).join(', '),
          })}
        </Text>
      ) : null}
    </View>
  );
}

/**
 * Under a job (AF38): use a template of the firm on it. A task list, checklist or document list is previewed and then
 * made; a message is previewed and made into a draft e-mail of the job's client. The job keeps the version it used.
 */
export function TemplateUseCard({
  jobId,
  clientId,
}: {
  jobId: string;
  clientId: string | undefined;
}) {
  const copyOf = useCopy();
  const flow = useTemplateUseFlow(jobId, clientId);
  const { picked, rendered, to } = flow;
  // `firm.templates` off: the library answers 404 and the card is not offered
  if (flow.hidden) return null;
  return (
    <Section id="tplib-use" title={copyOf('firm.tplib.use.title')}>
      {flow.uses.map((u, index) => (
        <Text key={index} variant="caption" testID={`tplib-used-${index}`}>
          {copyOf('firm.tplib.useLine', {
            kind: copyOf(`firm.tplib.kind.${u.kind}`),
            version: String(u.version),
          })}
        </Text>
      ))}
      {!flow.shown ? (
        <ChipButton
          testID="tplib-use-open"
          label={copyOf('firm.tplib.use.open')}
          onPress={flow.open}
        />
      ) : (
        <View style={{ gap: space.sm }}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
            {(flow.templates ?? []).map((template) => (
              <ChipButton
                key={template.id}
                testID={`tplib-pick-${template.id}`}
                label={template.name}
                selected={picked?.id === template.id}
                onPress={() => flow.pick(template)}
              />
            ))}
          </View>
          {flow.templates?.length === 0 ? (
            <Text testID="tplib-use-none">{copyOf('firm.tplib.use.none')}</Text>
          ) : null}
          {picked && rendered ? <Result rendered={rendered} /> : null}
          {picked?.kind === 'message' ? (
            <>
              <Field
                testID="tplib-use-to"
                label={copyOf('firm.tplib.use.to')}
                value={to}
                keyboardType="email-address"
                autoCapitalize="none"
                onChangeText={flow.setTo}
              />
              <PrimaryButton
                testID="tplib-use-draft"
                label={copyOf('firm.tplib.use.draft')}
                loading={flow.drafting}
                disabled={to.trim() === ''}
                onPress={flow.draft}
              />
            </>
          ) : picked ? (
            <PrimaryButton
              testID="tplib-use-apply"
              label={copyOf('firm.tplib.use.apply')}
              loading={flow.applying}
              onPress={flow.apply}
            />
          ) : null}
          {flow.line ? (
            <Text testID="tplib-use-line" accessibilityRole="alert">
              {flow.line}
            </Text>
          ) : null}
        </View>
      )}
    </Section>
  );
}
