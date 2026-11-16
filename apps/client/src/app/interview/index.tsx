import { useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ApiError } from '../../api/client';
import { LinkButton, PrimaryButton, Screen, Text } from '../../components/ui';
import { QuestionRenderer } from '../../interview/QuestionRenderer';
import { isSupportedSchema, localText, progressPercent } from '../../interview/logic';
import type { AnswerValue, Block, InterviewResponse, Question } from '../../interview/types';
import { useAuth, useColors, useI18n } from '../../providers';
import { breakpoints, radius, size, space } from '../../theme/tokens';

const TAX_YEAR = 2026;

type Load = { status: 'loading' } | { status: 'error'; code: string } | { status: 'ready' };

function errorCodeOf(e: unknown): string {
  return e instanceof ApiError ? e.code : 'generic';
}

export default function InterviewScreen() {
  const { api, state } = useAuth();
  const { t, lang, errorText } = useI18n();
  const colors = useColors();
  const router = useRouter();
  const { width } = useWindowDimensions();
  const desktop = width >= breakpoints.desktop;

  const [load, setLoad] = useState<Load>({ status: 'loading' });
  const [data, setData] = useState<InterviewResponse | null>(null);
  // Keys answered going forward in this session, so Back can re-show them in order.
  const [history, setHistory] = useState<string[]>([]);
  const seen = useRef<Record<string, Question>>({});
  // Set while the user is looking at an earlier question; the server still decides what is next.
  const [viewing, setViewing] = useState<Question | null>(null);
  const [busy, setBusy] = useState(false);
  const [serverError, setServerError] = useState<string | undefined>(undefined);
  const caseId = useRef<string | undefined>(undefined);

  const open = useCallback(async () => {
    setLoad({ status: 'loading' });
    try {
      if (!caseId.current) caseId.current = (await api.createCase(TAX_YEAR)).id;
      const res = await api.interview(caseId.current);
      if (res.step.question) seen.current[res.step.question.key] = res.step.question;
      setData(res);
      setViewing(null);
      setLoad({ status: 'ready' });
    } catch (e) {
      setLoad({ status: 'error', code: errorCodeOf(e) });
    }
  }, [api]);

  useEffect(() => {
    if (state.status === 'signedIn') void open();
    else if (state.status === 'signedOut') router.replace('/');
  }, [state.status, open, router]);

  const shown: Question | null = viewing ?? data?.step.question ?? null;

  async function submit(value: AnswerValue) {
    if (!data || !shown || busy) return;
    setBusy(true);
    setServerError(undefined);
    try {
      const res = await api.putAnswer(data.case.id, shown.key, value, data.case.version);
      if (res.step.question) seen.current[res.step.question.key] = res.step.question;
      setHistory((h) => (h[h.length - 1] === shown.key ? h : [...h, shown.key]));
      setViewing(null);
      setData(res);
    } catch (e) {
      const code = errorCodeOf(e);
      if (e instanceof ApiError && e.status === 409) {
        try {
          const res = await api.interview(data.case.id);
          if (res.step.question) seen.current[res.step.question.key] = res.step.question;
          setData(res);
          setViewing(null);
        } catch (e2) {
          setLoad({ status: 'error', code: errorCodeOf(e2) });
        }
        setServerError('case_changed');
      } else if (code === 'case_not_found') {
        caseId.current = undefined;
        setLoad({ status: 'error', code });
      } else {
        setServerError(code);
      }
    } finally {
      setBusy(false);
    }
  }

  function goBack() {
    const key = history[history.length - 1];
    const q = key ? seen.current[key] : undefined;
    if (!key || !q) return;
    setHistory((h) => h.slice(0, -1));
    setViewing(q);
    setServerError(undefined);
  }

  // ---- states other than a question ------------------------------------------------------

  if (load.status === 'loading') {
    return (
      <Screen>
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <ActivityIndicator color={colors.brand} accessibilityLabel={t('common.loading')} />
        </View>
      </Screen>
    );
  }

  if (load.status === 'error' || !data) {
    const code = load.status === 'error' ? load.code : 'generic';
    return (
      <Screen
        footer={
          <>
            <PrimaryButton
              testID="retry"
              label={t('common.tryAgain')}
              onPress={() => void open()}
            />
            <LinkButton label={t('interview.home')} onPress={() => router.replace('/')} />
          </>
        }
      >
        <Text variant="title" accessibilityRole="header" testID="load-error">
          {errorText(code === 'network' ? 'network' : code)}
        </Text>
      </Screen>
    );
  }

  if (!isSupportedSchema(data.step)) {
    return (
      <Screen
        footer={<LinkButton label={t('interview.home')} onPress={() => router.replace('/')} />}
      >
        <Text variant="question" accessibilityRole="header" testID="update-app">
          {t('interview.updateTitle')}
        </Text>
        <Text>{t('interview.updateBody')}</Text>
      </Screen>
    );
  }

  if (data.step.done || !shown) {
    return (
      <Screen
        footer={
          <PrimaryButton
            testID="done-continue"
            label={t('common.continue')}
            onPress={() => router.replace('/')}
          />
        }
      >
        <Text variant="question" accessibilityRole="header" testID="section-done">
          {t('interview.doneTitle')}
        </Text>
        <Text>{t('interview.doneBody')}</Text>
        <ProgressBar progress={data.step.progress} />
      </Screen>
    );
  }

  // ---- a question ------------------------------------------------------------------------

  const current = data.step.blocks.find((b) => b.state === 'current');
  const stage = current ?? data.step.blocks.find((b) => b.key === shown.block);
  const header = (
    <View style={{ gap: space.sm }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Text variant="label" testID="stage-name">
          {stage ? localText(stage.title, lang) : ''}
        </Text>
        <LinkButton testID="home" label={t('interview.home')} onPress={() => router.replace('/')} />
      </View>
      <ProgressBar progress={data.step.progress} />
    </View>
  );

  const renderer = (
    <QuestionRenderer
      key={shown.key}
      question={shown}
      currency={data.case.currency}
      stored={viewing ? (data.answers[viewing.key] ?? null) : data.currentValue}
      serverError={serverError}
      busy={busy}
      canGoBack={history.length > 0}
      onGoBack={goBack}
      onSubmit={(v) => void submit(v)}
    />
  );

  if (desktop) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}>
        <View
          style={{
            flex: 1,
            flexDirection: 'row',
            gap: space.xxl,
            padding: space.xl,
            justifyContent: 'center',
          }}
        >
          <View style={{ width: 240 }}>
            <BlockList blocks={data.step.blocks} />
          </View>
          <View style={{ flex: 1, maxWidth: size.contentWidth, gap: space.lg }}>
            {header}
            {renderer}
          </View>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <Screen>
      {header}
      {renderer}
    </Screen>
  );
}

function ProgressBar({ progress }: { progress: { answered: number; total: number } }) {
  const colors = useColors();
  const { t } = useI18n();
  const pct = progressPercent(progress);
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={`${t('interview.progress')}: ${progress.answered} ${t('interview.optionCount')} ${progress.total}`}
      accessibilityValue={{ min: 0, max: progress.total, now: progress.answered }}
      style={{ height: 6, borderRadius: radius.pill, backgroundColor: colors.border }}
    >
      <View
        style={{
          height: 6,
          width: `${pct}%`,
          borderRadius: radius.pill,
          backgroundColor: colors.brand,
        }}
      />
    </View>
  );
}

const SYMBOL: Record<Block['state'], string> = { done: '✓', current: '●', todo: '○' };

/** Desktop stage list: each state has a symbol and a word, never colour alone. */
function BlockList({ blocks }: { blocks: Block[] }) {
  const { t, lang } = useI18n();
  const colors = useColors();
  return (
    <View style={{ gap: space.md }} accessibilityRole="list">
      <Text variant="label" color={colors.textSecondary}>
        {t('interview.stages')}
      </Text>
      {blocks.map((b) => (
        <View
          key={b.key}
          testID={`block-${b.key}`}
          accessible
          accessibilityLabel={`${localText(b.title, lang)}, ${t(`interview.stage.${b.state}`)}`}
          style={{ flexDirection: 'row', gap: space.sm, minHeight: size.touchTarget / 1.5 }}
        >
          <Text variant="body" color={b.state === 'current' ? colors.brand : colors.textSecondary}>
            {SYMBOL[b.state]}
          </Text>
          <View style={{ flex: 1 }}>
            <Text variant={b.state === 'current' ? 'answer' : 'body'}>
              {localText(b.title, lang)}
            </Text>
            <Text variant="caption" color={colors.textSecondary}>
              {t(`interview.stage.${b.state}`)}
            </Text>
          </View>
        </View>
      ))}
    </View>
  );
}
