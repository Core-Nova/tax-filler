import { useState } from 'react';
import { View } from 'react-native';
import { Field, PrimaryButton, Text } from '../../../components/ui';
import { localText } from '../../../interview/logic';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import { formatDate } from '../../../i18n/dates';
import { useCopy } from '../../../i18n/useCopy';
import { useJobRequests } from '../hooks/useJobRequests';
import { TypeSheet, useDocumentTypes } from '../../documentTypes';
import { LINE_KINDS, type RequestView, lineOfType } from '../model/jobRequests';
import { Section } from './FileParts';
import { ChipButton } from './FirmParts';
import { TypeFacts } from './TypeFacts';
import { ReturnItemTools } from '../returnItems';

type Flow = ReturnType<typeof useJobRequests>;

function RequestBlock({
  request,
  flow,
  clientId,
}: {
  request: RequestView;
  flow: Flow;
  clientId: string;
}) {
  const colors = useColors();
  const copyOf = useCopy();
  const { lang } = useI18n();
  return (
    <View style={{ gap: space.xs }} testID={`jobreq-${request.id}`}>
      <Text variant="label">{request.title || copyOf('firm.jobreq.title')}</Text>
      <Text testID={`jobreq-status-${request.id}`}>
        {`${copyOf(`firm.jobreq.status.${request.status}`)} · ${copyOf('firm.jobreq.progress', {
          received: String(request.received),
          required: String(request.required),
        })}`}
      </Text>
      {request.sentOn ? (
        <Text variant="caption" color={colors.textSecondary}>
          {copyOf('firm.jobreq.sentOn', { date: formatDate(request.sentOn, lang) })}
          {request.lastReminderOn
            ? ` · ${copyOf('firm.jobreq.lastReminder', { date: formatDate(request.lastReminderOn, lang) })}`
            : ''}
        </Text>
      ) : null}
      {request.lines.map((l) => (
        <View key={l.id} style={{ gap: space.xs }}>
          <Text testID={`jobreq-line-${l.id}`}>
            {`${l.received ? '✓' : '○'} ${l.title}${l.period ? ` (${l.period})` : ''}${
              l.required ? '' : ` · ${copyOf('firm.jobreq.line.optional')}`
            } · ${copyOf(l.received ? 'firm.jobreq.line.received' : 'firm.jobreq.line.missing')}`}
          </Text>
          <ReturnItemTools request={request} line={l} clientId={clientId} />
        </View>
      ))}
      {request.open ? (
        <ChipButton
          testID={`jobreq-nudge-${request.id}`}
          label={copyOf('firm.jobreq.nudge')}
          disabled={flow.nudging}
          onPress={() => flow.nudge(request.id)}
        />
      ) : null}
    </View>
  );
}

function LineFields({ flow }: { flow: Flow }) {
  const copyOf = useCopy();
  const { lang } = useI18n();
  const types = useDocumentTypes('firm');
  // the line the picker is open for
  const [picking, setPicking] = useState<number | null>(null);
  const lines = flow.form?.lines ?? [];
  return (
    <>
      {lines.map((l, index) => (
        <View key={index} style={{ gap: space.sm }} testID={`jobreq-form-line-${index}`}>
          {types.status === 'off' ? null : (
            <View style={{ flexDirection: 'row' }}>
              <ChipButton
                testID={`jobreq-type-${String(index)}`}
                label={copyOf('firm.doctype.request.pick')}
                onPress={() => {
                  setPicking(index);
                }}
              />
            </View>
          )}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
            {LINE_KINDS.map((kind) => (
              <ChipButton
                key={kind}
                testID={`jobreq-kind-${index}-${kind}`}
                label={copyOf(`firm.jobreq.kind.${kind}`)}
                selected={l.kind === kind}
                onPress={() => flow.change(index, { kind })}
              />
            ))}
          </View>
          <Field
            testID={`jobreq-line-title-${index}`}
            label={copyOf('firm.jobreq.form.line')}
            value={l.title}
            onChangeText={(title) => flow.change(index, { title })}
          />
          <Field
            testID={`jobreq-line-period-${index}`}
            label={copyOf('firm.jobreq.form.period')}
            value={l.period}
            autoCapitalize="none"
            onChangeText={(period) => flow.change(index, { period })}
          />
          <Field
            testID={`jobreq-line-note-${index}`}
            label={copyOf('firm.jobreq.form.note')}
            value={l.note}
            onChangeText={(note) => flow.change(index, { note })}
          />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
            <ChipButton
              testID={`jobreq-required-${index}`}
              label={copyOf('firm.jobreq.form.required')}
              selected={l.required}
              onPress={() => flow.change(index, { required: !l.required })}
            />
            {lines.length > 1 ? (
              <ChipButton
                testID={`jobreq-remove-${index}`}
                label={copyOf('firm.jobreq.form.removeLine')}
                onPress={() => flow.removeLine(index)}
              />
            ) : null}
          </View>
        </View>
      ))}
      <TypeSheet
        visible={picking !== null}
        types={types}
        audience="firm"
        current={picking === null ? undefined : lines[picking]?.docType}
        recognised={undefined}
        confirmLabel={copyOf('firm.doctype.request.save')}
        facts={(type) => <TypeFacts type={type} />}
        onPick={(type) => {
          if (picking !== null) {
            flow.change(picking, lineOfType(type, localText(type.title, lang)));
          }
          setPicking(null);
        }}
        onClose={() => {
          setPicking(null);
        }}
      />
    </>
  );
}

/**
 * Under a job (AF09, `firm.document_requests`): what the client was asked for, line by line, with a nudge, and the
 * form that asks for more. Hidden while the requests cannot be read (the firm has none of this on). A request made from
 * a document-request template (AF38) shows here too, because it is linked to the job.
 */
export function JobRequestsCard({
  job,
}: {
  job: { id: string; clientId: string; entityId?: string; period?: unknown };
}) {
  const copyOf = useCopy();
  const flow = useJobRequests(job);
  if (flow.failed) return null;
  return (
    <Section id="jobreq" title={copyOf('firm.jobreq.title')} note={copyOf('firm.jobreq.note')}>
      {!flow.loading && flow.requests.length === 0 && !flow.form ? (
        <Text testID="jobreq-none">{copyOf('firm.jobreq.none')}</Text>
      ) : null}
      {flow.requests.map((request) => (
        <RequestBlock key={request.id} request={request} flow={flow} clientId={job.clientId} />
      ))}
      {flow.form ? (
        <View style={{ gap: space.md }} testID="jobreq-form">
          <Field
            testID="jobreq-title"
            label={copyOf('firm.jobreq.form.title')}
            placeholder={copyOf('firm.jobreq.form.titlePlaceholder')}
            value={flow.form.title}
            onChangeText={flow.setTitle}
          />
          <LineFields flow={flow} />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
            <ChipButton
              testID="jobreq-add-line"
              label={copyOf('firm.jobreq.form.addLine')}
              onPress={flow.addLine}
            />
          </View>
          <PrimaryButton
            testID="jobreq-send"
            label={copyOf('firm.jobreq.form.send')}
            loading={flow.sending}
            onPress={flow.submit}
          />
        </View>
      ) : (
        <ChipButton testID="jobreq-open" label={copyOf('firm.jobreq.add')} onPress={flow.open} />
      )}
      {flow.line ? (
        <Text testID="jobreq-line" accessibilityRole="alert">
          {copyOf(flow.line)}
        </Text>
      ) : null}
    </Section>
  );
}
