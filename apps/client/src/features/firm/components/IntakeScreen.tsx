import { useCallback, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { Field, PrimaryButton } from '../../../components/ui';
import { space } from '../../../theme/tokens';
import { useCopy } from '../../../i18n/useCopy';
import { useDirectory } from '../hooks/useDirectory';
import { formatDate } from '../../../i18n/dates';
import { intakeBody, intakeProblem, intakeRow } from '../model/aml';
import { useI18n } from '../../../providers';
import { Caption, ChoiceRow } from './FileParts';
import { FirmFrame } from './FirmParts';
import { RecordList, type RowInfo } from './RecordSections';

/** Intake forms sent to a client alone or as a job step, with the answers received (AF34). */
export function IntakeScreen({ onOpen }: { onOpen: (type: string, id: string) => void }) {
  const copyOf = useCopy();
  const { lang } = useI18n();
  const directory = useDirectory();
  const [clientId, setClientId] = useState('');
  const [template, setTemplate] = useState('');
  const [shown, setShown] = useState(false);
  const problem = shown ? intakeProblem({ clientId, templateKey: template }) : null;
  const describe = useCallback(
    (record: Parameters<typeof intakeRow>[0]): RowInfo => {
      const r = intakeRow(record);
      const dates = [
        r.sentAt ? copyOf('firm.intake.sent', { date: formatDate(r.sentAt, lang) }) : '',
        r.submittedAt
          ? copyOf('firm.intake.submitted', { date: formatDate(r.submittedAt, lang) })
          : '',
      ];
      return {
        title: `${r.clientId ? directory.clientName(r.clientId) : ''} · ${r.templateKey}`,
        lines: [r.statusLabel, copyOf('firm.intake.answers', { n: String(r.answered) }), ...dates],
      };
    },
    [copyOf, directory, lang],
  );
  return (
    <FirmFrame title={copyOf('firm.intake.title')}>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ gap: space.md, paddingBottom: space.xl }}
      >
        <RecordList
          id="intake"
          title={copyOf('firm.intake.forms')}
          note={copyOf('firm.intake.note')}
          type="intake-forms"
          describe={describe}
          onOpen={onOpen}
          empty={copyOf('firm.intake.empty')}
          form={(ctx) => (
            <View style={{ gap: space.sm }} testID="intake-form">
              <Caption text={copyOf('firm.intake.client')} />
              <ChoiceRow
                id="intake-client"
                choices={directory.clients.map((c) => ({ value: c.id, label: c.name }))}
                value={clientId}
                onChange={setClientId}
              />
              <Field
                testID="intake-template"
                label={copyOf('firm.intake.template')}
                hint={copyOf('firm.intake.templateHint')}
                value={template}
                onChangeText={setTemplate}
                autoCapitalize="none"
                {...(problem === 'template'
                  ? { error: copyOf('firm.intake.templateInvalid') }
                  : {})}
              />
              <PrimaryButton
                testID="intake-create"
                label={copyOf('firm.intake.create')}
                loading={ctx.busy}
                onPress={() => {
                  setShown(true);
                  if (intakeProblem({ clientId, templateKey: template })) return;
                  void ctx.writes
                    .create(intakeBody({ clientId, templateKey: template }))
                    .then((ok) => {
                      if (ok) {
                        setTemplate('');
                        setShown(false);
                      }
                    });
                }}
              />
            </View>
          )}
        />
      </ScrollView>
    </FirmFrame>
  );
}
