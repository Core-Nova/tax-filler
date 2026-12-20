import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Platform, View, findNodeHandle } from 'react-native';
import { Card, LinkButton, PrimaryButton, Text } from '../../../components/ui';
import { QuestionRenderer } from '../../../interview/QuestionRenderer';
import { localText } from '../../../interview/logic';
import type { AnswerValue, BlockPage, Question, Step } from '../../../interview/types';
import { useColors, useI18n } from '../../../providers';
import { size, space } from '../../../theme/tokens';
import { HealthConsentGate } from '../../account';
import { useFlag } from '../../flags/useFlag';
import { useFrameMode } from '../hooks/useFrameMode';
import { useInterviewFrame } from './useInterviewFrame';
import { focusTarget, hasPreviousBlock, isPageComplete } from '../model/blockPage';
import { stageLine, stageOf } from '../model/stage';
import { FRAME_MAX } from '../model/frameLayout';
import { InterviewFrame } from './InterviewFrame';
import { TopHelp } from './QuestionScreen';
import { ReassuranceStrip } from './ReassuranceStrip';
import { StageProgress } from './StageProgress';

export interface BlockPageScreenProps {
  step: Step;
  page: BlockPage;
  currency: string;
  /** The case's country (the health-data consent step knows its questions by it). */
  country?: string;
  /** The case, for the stage list and the running amount in the side panel. */
  caseId?: string;
  /** Opens an answered question (a done stage of the stage list); left out, stages are not links. */
  onOpenQuestion?: (key: string) => void;
  /** Keys whose answer is being saved right now. */
  busyKeys: string[];
  /** Error code of the last failed save, under the field that caused it. */
  errors: Record<string, string>;
  /** Error of Next or Back, which belong to no field. */
  pageError?: string | undefined;
  navigating: boolean;
  onAnswer: (key: string, value: AnswerValue) => void;
  onNext: () => void;
  onBack: () => void;
  onHome: () => void;
}

/** Text for screen readers only: out of sight, but in the reading order. */
const visuallyHidden = {
  position: 'absolute',
  width: 1,
  height: 1,
  margin: -1,
  padding: 0,
  overflow: 'hidden',
} as const;

const NEXT_REASON_ID = 'block-next-reason';

type GroupNode = { focus?: () => void };

/** Moves keyboard and screen-reader focus to a question's group. */
function focusGroup(node: GroupNode | null | undefined): void {
  if (!node) return;
  if (Platform.OS === 'web') {
    node.focus?.();
    return;
  }
  const handle = findNodeHandle(node as never);
  if (handle) AccessibilityInfo.setAccessibilityFocus(handle);
}

/**
 * Focus goes to the first unanswered question after a re-render, but only when a follow-up
 * appeared; answering never moves focus away from where the user is working.
 */
function useFocusNewFollowUp(
  page: BlockPage,
  groups: React.RefObject<Record<string, GroupNode | null>>,
): void {
  const before = useRef<{ block: string; keys: string[] } | null>(null);
  useEffect(() => {
    const prior = before.current?.block === page.block ? before.current.keys : null;
    const target = focusTarget(prior, page);
    before.current = { block: page.block, keys: page.questions.map((q) => q.key) };
    if (target) focusGroup(groups.current[target]);
  }, [page, groups]);
}

/** A question of the page: its text as a level-2 heading with the "Why do we ask?" link. */
function PageQuestionHeading({ question }: { question: Question }) {
  const { lang, t } = useI18n();
  const [helpOpen, setHelpOpen] = useState(false);
  const helpInPanel = useFrameMode() === 'desktop';
  const help = helpInPanel ? '' : localText(question.help, lang);
  return (
    <View style={{ gap: space.sm }}>
      <Text
        variant="questionLarge"
        accessibilityRole="header"
        aria-level={2}
        testID={`question-text-${question.key}`}
      >
        {localText(question.text, lang)}
      </Text>
      {help ? (
        <View style={{ gap: space.sm, alignItems: 'flex-start' }}>
          <LinkButton
            testID={`help-link-${question.key}`}
            label={helpOpen ? t('interview.helpHide') : t('interview.help')}
            align="flex-start"
            onPress={() => setHelpOpen((o) => !o)}
          />
          {helpOpen ? (
            <Card>
              <Text testID={`help-text-${question.key}`}>{help}</Text>
            </Card>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

function BackRow({ show, onBack }: { show: boolean; onBack: () => void }) {
  const colors = useColors();
  const { t } = useI18n();
  return (
    <View style={{ minHeight: size.touchTarget, justifyContent: 'center' }}>
      {show ? (
        <LinkButton
          testID="back"
          label={`‹ ${t('common.back')}`}
          accessibilityLabel={t('common.back')}
          color={colors.textSecondary}
          align="flex-start"
          onPress={onBack}
        />
      ) : null}
    </View>
  );
}

/** Box of the Next button: full width on a phone, 320 wide under the content elsewhere. */
function buttonBox(at: 'start' | 'centre' | 'phone') {
  if (at === 'phone') return {};
  return {
    width: size.frameButton,
    maxWidth: '100%',
    alignSelf: at === 'start' ? 'flex-start' : 'center',
  } as const;
}

function NextButton({
  complete,
  loading,
  align,
  onNext,
}: {
  complete: boolean;
  loading: boolean;
  align: 'start' | 'centre' | 'phone';
  onNext: () => void;
}) {
  const { t } = useI18n();
  const reason = t('interview.nextWhy');
  return (
    <View style={{ gap: space.sm, paddingTop: space.md, ...buttonBox(align) }}>
      <PrimaryButton
        testID="next"
        label={t('interview.next')}
        disabled={!complete}
        loading={loading}
        hint={complete ? undefined : reason}
        describedBy={complete ? undefined : NEXT_REASON_ID}
        onPress={onNext}
      />
      {complete ? null : (
        <Text nativeID={NEXT_REASON_ID} testID="next-reason" style={visuallyHidden}>
          {reason}
        </Text>
      )}
    </View>
  );
}

/** Style of the page column on a phone and a tablet; a desktop adds the margins of the frame. */
const columnStyle = {
  width: '100%',
  maxWidth: size.contentWidth,
  paddingHorizontal: size.screenPadding,
  paddingTop: space.lg,
  paddingBottom: space.xl,
  gap: space.lg,
} as const;

/**
 * Desktop: a whole block of questions on one page, in the 640 column, each with the renderer the
 * phone uses. Answers are posted as they are given; the page re-renders from the server's
 * response, so follow-ups appear in place and answers that no longer apply disappear. From 1168
 * the page sits in the questionnaire frame: stage list left, running amount and help right.
 */
export function BlockPageScreen(props: BlockPageScreenProps) {
  const { step, page, currency, busyKeys, errors, pageError, navigating } = props;
  const colors = useColors();
  const { t, lang, errorText } = useI18n();
  const guideOn = useFlag('questionnaire.guide');
  const [helpOpen, setHelpOpen] = useState(false);
  const [focused, setFocused] = useState<string | undefined>(undefined);
  const groups = useRef<Record<string, GroupNode | null>>({});
  useFocusNewFollowUp(page, groups);

  const first = page.questions[0];
  const stage = first ? stageOf(step, first, lang) : undefined;
  const block = step.blocks.find((b) => b.key === page.block);
  const guideLine = guideOn ? localText(block?.guide, lang) : '';
  const inFocus = page.questions.find((q) => q.key === focused) ?? first;
  const frame = useInterviewFrame({
    step,
    caseId: props.caseId,
    currency,
    inView: first ? { block: page.block, key: first.key } : undefined,
    goToQuestion: props.onOpenQuestion,
    help: inFocus ? localText(inFocus.help, lang) : '',
  });
  const buttonAt =
    frame.mode === 'desktop' ? 'start' : frame.mode === 'tablet' ? 'centre' : 'phone';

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
      columnTestID="block-page"
      scroll
    >
      {helpOpen ? <TopHelp onHome={props.onHome} onClose={() => setHelpOpen(false)} /> : null}
      <StageProgress
        progress={step.progress}
        stageText={stage ? stageLine(stage, t('interview.optionCount')) : ''}
        showAvatar={guideOn}
        {...(frame.stageButton ? { stageButton: frame.stageButton } : {})}
      />
      <BackRow show={hasPreviousBlock(step, page)} onBack={props.onBack} />
      <Text variant="title" accessibilityRole="header" testID="block-title">
        {block ? localText(block.title, lang) : ''}
      </Text>
      {guideLine ? (
        <Text color={colors.textSecondary} testID="guide-line">
          {guideLine}
        </Text>
      ) : null}
      {page.questions.map((q) => (
        <View
          key={q.key}
          ref={(node) => {
            groups.current[q.key] = node as GroupNode | null;
          }}
          role="group"
          aria-label={localText(q.text, lang)}
          testID={`question-${q.key}`}
          focusable
          tabIndex={-1}
          onFocus={() => setFocused(q.key)}
          style={{ gap: space.md }}
        >
          <HealthConsentGate
            question={q}
            country={props.country}
            serverError={errors[q.key]}
            layout="inline"
            onDecline={(none) => {
              if (none !== null) props.onAnswer(q.key, none);
            }}
          >
            {(shownError) => (
              <QuestionRenderer
                key={q.key}
                inline
                question={q}
                currency={currency}
                stored={page.values[q.key] ?? null}
                serverError={shownError}
                busy={busyKeys.includes(q.key)}
                header={<PageQuestionHeading question={q} />}
                onSubmit={(v) => props.onAnswer(q.key, v)}
              />
            )}
          </HealthConsentGate>
        </View>
      ))}
      {pageError ? (
        <Text variant="label" color={colors.error} accessibilityRole="alert" testID="page-error">
          {`⚠ ${errorText(pageError)}`}
        </Text>
      ) : null}
      <NextButton
        complete={isPageComplete(page)}
        loading={navigating}
        align={buttonAt}
        onNext={props.onNext}
      />
      {frame.drawer}
    </InterviewFrame>
  );
}
