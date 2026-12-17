import { useState } from 'react';
import { View } from 'react-native';
import { Card, LinkButton, SecondaryButton, Text } from '../../../components/ui';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import { type CorrectionPanelModel, shortDate } from '../model/correction';

export interface CorrectionPanelProps {
  model: CorrectionPanelModel;
  busy: boolean;
  /** Why the last action did not work, already translated. */
  error?: string | undefined;
  onMarkFiled: () => void;
  onStart: () => void;
  onContinue: () => void;
  onOpenOriginal: (caseId: string) => void;
}

/** "Check the deadline with the NRA", with the rule pack's dates when they are known (`[verify deadline]`). */
function DeadlineNotice({
  window,
}: {
  window: Extract<CorrectionPanelModel, { notice: boolean }>['window'];
}) {
  const colors = useColors();
  const { t } = useI18n();
  return (
    <View testID="correction-notice" accessibilityRole="alert" style={{ gap: space.xs }}>
      <Text>{t('correction.notice')}</Text>
      {window ? (
        <Text color={colors.textSecondary} testID="correction-dates">
          {t('correction.dates')
            .replace('{deadline}', shortDate(window.filingDeadline))
            .replace('{limit}', shortDate(window.correctionLimit))}
        </Text>
      ) : null}
    </View>
  );
}

function ErrorLine({ error }: { error?: string | undefined }) {
  const colors = useColors();
  if (!error) return null;
  return (
    <Text color={colors.error} accessibilityRole="alert" testID="correction-error">
      {error}
    </Text>
  );
}

/** Marking filed freezes the return: the first tap asks, the second confirms. */
function MarkFiled({ props }: { props: CorrectionPanelProps }) {
  const { t } = useI18n();
  const [asking, setAsking] = useState(false);
  return (
    <Card>
      <Text testID="correction-mark-intro">{t('correction.markIntro')}</Text>
      {asking ? (
        <>
          <Text testID="correction-mark-confirm-text">{t('correction.markConfirm')}</Text>
          <SecondaryButton
            testID="correction-mark-confirm"
            label={t('correction.markYes')}
            onPress={() => !props.busy && props.onMarkFiled()}
          />
          <LinkButton
            testID="correction-mark-cancel"
            label={t('correction.cancel')}
            onPress={() => setAsking(false)}
          />
        </>
      ) : (
        <SecondaryButton
          testID="correction-mark"
          label={t('correction.mark')}
          onPress={() => setAsking(true)}
        />
      )}
      <ErrorLine error={props.error} />
    </Card>
  );
}

function Filed({
  props,
  model,
}: {
  props: CorrectionPanelProps;
  model: Extract<CorrectionPanelModel, { kind: 'filed' }>;
}) {
  const { t } = useI18n();
  return (
    <Card>
      <Text variant="answer" testID="correction-filed">
        {t('correction.filed')}
      </Text>
      {model.action === 'start' ? (
        <>
          {model.notice ? <DeadlineNotice window={model.window} /> : null}
          <SecondaryButton
            testID="correction-start"
            label={t('correction.start')}
            onPress={() => !props.busy && props.onStart()}
          />
        </>
      ) : null}
      {model.action === 'continue' ? (
        <SecondaryButton
          testID="correction-continue"
          label={t('correction.continue')}
          onPress={props.onContinue}
        />
      ) : null}
      <ErrorLine error={props.error} />
    </Card>
  );
}

function Corrective({
  props,
  model,
}: {
  props: CorrectionPanelProps;
  model: Extract<CorrectionPanelModel, { kind: 'corrective' }>;
}) {
  const { t } = useI18n();
  return (
    <Card>
      <Text variant="answer" testID="correction-banner">
        {t('correction.banner')}
      </Text>
      {model.notice ? <DeadlineNotice window={model.window} /> : null}
      <LinkButton
        testID="correction-original"
        align="flex-start"
        label={`${t('correction.openOriginal')} ›`}
        accessibilityLabel={t('correction.openOriginal')}
        onPress={() => props.onOpenOriginal(model.originalCaseId)}
      />
    </Card>
  );
}

/** The correction side of a return (PV20): mark it filed, correct a filed one, or the banner of a correction. */
export function CorrectionPanel(props: CorrectionPanelProps) {
  const { model } = props;
  switch (model.kind) {
    case 'markFiled':
      return <MarkFiled props={props} />;
    case 'filed':
      return <Filed props={props} model={model} />;
    case 'corrective':
      return <Corrective props={props} model={model} />;
    default:
      return null;
  }
}
