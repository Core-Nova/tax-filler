import { useState } from 'react';
import { View } from 'react-native';
import { Card, LinkButton, Text } from '../../../components/ui';
import { QuestionRenderer } from '../../../interview/QuestionRenderer';
import { backTarget } from '../../../interview/logic';
import { useShortcuts } from '../../../interview/shortcuts';
import type { AnswerValue, Question, Step } from '../../../interview/types';
import { useColors, useI18n } from '../../../providers';
import { size, space } from '../../../theme/tokens';
import { localText } from '../../../interview/logic';
import { useFlag } from '../../flags/useFlag';
import { useInterviewFrame } from '../hooks/useInterviewFrame';
import type { SaveState } from '../model/saveStatus';
import { guideLineFor, isNewReturn, stageLine, stageOf } from '../model/stage';
import { FRAME_MAX } from '../model/frameLayout';
import { InterviewFrame } from './InterviewFrame';
import { GreetingHeader } from './GreetingHeader';
import { QuestionHeading } from './QuestionHeading';
import { ReassuranceStrip } from './ReassuranceStrip';
import { SaveIndicator } from './SaveIndicator';
import { StageProgress } from './StageProgress';

export interface QuestionScreenProps {
  step: Step;
  question: Question;
  currency: string;
  /** The case, for the stage list and the running amount; without it the side panel has no amount. */
  caseId?: string;
  /** Opens an answered question (a done stage of the stage list); left out, stages are not links. */
  onOpenQuestion?: (key: string) => void;
  stored: AnswerValue | null;
  busy: boolean;
  serverError?: string | undefined;
  /** The offline queue's state; left out, no status is shown. */
  saveState?: SaveState;
  onRetrySave?: () => void;
  onSubmit: (value: AnswerValue) => void;
  onGoBack: () => void;
  onHome: () => void;
}

/** Help from the strip: reassurance and the way out to Home. */
export function TopHelp({ onHome, onClose }: { onHome: () => void; onClose: () => void }) {
  const { t } = useI18n();
  return (
    <Card>
      <Text testID="help-top-text">{t('interview.helpTopBody')}</Text>
      <LinkButton testID="home" label={t('interview.home')} onPress={onHome} />
      <LinkButton testID="help-top-close" label={t('interview.helpTopClose')} onPress={onClose} />
    </Card>
  );
}

/** The heading block: the greeting on a new return, else Mara and her line above the question. */
function headingFor(props: QuestionScreenProps, guideOn: boolean, lang: 'bg' | 'en') {
  const { step, question } = props;
  const line = guideOn ? guideLineFor(step, question, lang) : '';
  if (guideOn && isNewReturn(step)) {
    return (
      <>
        <GreetingHeader line={line} />
        <QuestionHeading question={question} showAvatar={false} />
      </>
    );
  }
  return <QuestionHeading question={question} guideLine={line} showAvatar={guideOn} />;
}

/** Style of the question column on a phone; tablets use it as it is. */
const columnStyle = {
  flex: 1,
  width: '100%',
  maxWidth: size.phoneColumn,
  alignSelf: 'center',
  paddingHorizontal: size.screenPadding,
  paddingTop: space.lg,
  paddingBottom: space.lg,
  gap: space.sm,
} as const;

/**
 * One question, in the order of the design: reassurance strip, progress with the small avatar,
 * stage name, Back, then Mara, the serif question, "Why do we ask?" and the answers. From the
 * tablet width it sits in the questionnaire frame (stage list, side panel, drawer).
 */
export function QuestionScreen(props: QuestionScreenProps) {
  const { step, question, currency, stored, busy, serverError, onSubmit, onGoBack, onHome } = props;
  const { saveState = 'idle', onRetrySave } = props;
  const colors = useColors();
  const { t, lang } = useI18n();
  const guideOn = useFlag('questionnaire.guide');
  const [helpOpen, setHelpOpen] = useState(false);
  useShortcuts({ back: onGoBack }, backTarget(step) !== undefined && !busy);
  const stage = stageOf(step, question, lang);
  const frame = useInterviewFrame({
    step,
    caseId: props.caseId,
    currency,
    inView: { block: question.block, key: question.key },
    goToQuestion: props.onOpenQuestion,
    help: localText(question.help, lang),
  });
  const buttonAt = { phone: 'phone', tablet: 'centre', desktop: 'start' }[frame.mode] as
    'phone' | 'centre' | 'start';

  return (
    <InterviewFrame
      mode={frame.mode}
      strip={
        <ReassuranceStrip
          helpOpen={helpOpen}
          onHelp={() => setHelpOpen((o) => !o)}
          {...(frame.mode === 'desktop' ? { maxWidth: FRAME_MAX } : {})}
        />
      }
      stages={frame.stages}
      panel={frame.panel}
      columnStyle={columnStyle}
    >
      {helpOpen ? <TopHelp onHome={onHome} onClose={() => setHelpOpen(false)} /> : null}
      <StageProgress
        progress={step.progress}
        stageText={stage ? stageLine(stage, t('interview.optionCount')) : ''}
        showAvatar={guideOn}
        {...(frame.stageButton ? { stageButton: frame.stageButton } : {})}
      />
      {onRetrySave ? <SaveIndicator state={saveState} onRetry={onRetrySave} /> : null}
      <View style={{ minHeight: size.touchTarget, justifyContent: 'center' }}>
        {backTarget(step) !== undefined ? (
          <LinkButton
            testID="back"
            label={`‹ ${t('common.back')}`}
            accessibilityLabel={t('common.back')}
            color={colors.textSecondary}
            align="flex-start"
            onPress={onGoBack}
          />
        ) : null}
      </View>
      <QuestionRenderer
        key={question.key}
        question={question}
        currency={currency}
        stored={stored}
        serverError={serverError}
        busy={busy}
        buttonAt={buttonAt}
        header={headingFor(props, guideOn, lang)}
        onSubmit={onSubmit}
      />
      {frame.drawer}
    </InterviewFrame>
  );
}
