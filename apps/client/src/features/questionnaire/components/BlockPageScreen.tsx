import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Platform, ScrollView, View, findNodeHandle } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Card, LinkButton, PrimaryButton, Text } from '../../../components/ui';
import { QuestionRenderer } from '../../../interview/QuestionRenderer';
import { localText } from '../../../interview/logic';
import type { AnswerValue, BlockPage, Question, Step } from '../../../interview/types';
import { useColors, useI18n } from '../../../providers';
import { size, space } from '../../../theme/tokens';
import { useFlag } from '../../flags/useFlag';
import { focusTarget, hasPreviousBlock, isPageComplete } from '../model/blockPage';
import { stageLine, stageOf } from '../model/stage';
import { TopHelp } from './QuestionScreen';
import { ReassuranceStrip } from './ReassuranceStrip';
import { StageProgress } from './StageProgress';

export interface BlockPageScreenProps {
  step: Step;
  page: BlockPage;
  currency: string;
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
  const help = localText(question.help, lang);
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

function NextButton({
  complete,
  loading,
  onNext,
}: {
  complete: boolean;
  loading: boolean;
  onNext: () => void;
}) {
  const { t } = useI18n();
  const reason = t('interview.nextWhy');
  return (
    <View style={{ gap: space.sm, paddingTop: space.md }}>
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

/**
 * Desktop: a whole block of questions on one page, in the 640 column, each with the renderer the
 * phone uses. Answers are posted as they are given; the page re-renders from the server's
 * response, so follow-ups appear in place and answers that no longer apply disappear.
 */
export function BlockPageScreen(props: BlockPageScreenProps) {
  const { step, page, currency, busyKeys, errors, pageError, navigating } = props;
  const colors = useColors();
  const { t, lang, errorText } = useI18n();
  const guideOn = useFlag('questionnaire.guide');
  const [helpOpen, setHelpOpen] = useState(false);
  const groups = useRef<Record<string, GroupNode | null>>({});
  useFocusNewFollowUp(page, groups);

  const first = page.questions[0];
  const stage = first ? stageOf(step, first, lang) : undefined;
  const block = step.blocks.find((b) => b.key === page.block);
  const guideLine = guideOn ? localText(block?.guide, lang) : '';

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}>
      <ReassuranceStrip helpOpen={helpOpen} onHelp={() => setHelpOpen((o) => !o)} />
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ alignItems: 'center' }}
        keyboardShouldPersistTaps="handled"
      >
        <View
          testID="block-page"
          style={{
            width: '100%',
            maxWidth: size.contentWidth,
            paddingHorizontal: size.screenPadding,
            paddingTop: space.lg,
            paddingBottom: space.xl,
            gap: space.lg,
          }}
        >
          {helpOpen ? <TopHelp onHome={props.onHome} onClose={() => setHelpOpen(false)} /> : null}
          <StageProgress
            progress={step.progress}
            stageText={stage ? stageLine(stage, t('interview.optionCount')) : ''}
            showAvatar={guideOn}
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
              style={{ gap: space.md }}
            >
              <QuestionRenderer
                key={q.key}
                inline
                question={q}
                currency={currency}
                stored={page.values[q.key] ?? null}
                serverError={errors[q.key]}
                busy={busyKeys.includes(q.key)}
                header={<PageQuestionHeading question={q} />}
                onSubmit={(v) => props.onAnswer(q.key, v)}
              />
            </View>
          ))}
          {pageError ? (
            <Text
              variant="label"
              color={colors.error}
              accessibilityRole="alert"
              testID="page-error"
            >
              {`⚠ ${errorText(pageError)}`}
            </Text>
          ) : null}
          <NextButton complete={isPageComplete(page)} loading={navigating} onNext={props.onNext} />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
