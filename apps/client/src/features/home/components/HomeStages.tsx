import { View } from 'react-native';
import { Card, Text } from '../../../components/ui';
import { fill } from '../../../documents/logic';
import type { MessageKey } from '../../../i18n/messages';
import type { CaseInfo } from '../../../interview/types';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import { type HomeData, type StageState, focusIsHomeCase } from '../model/home';
import { type ReturnState, reasonKey, stateOf } from '../model/returns';

/** State is never colour alone: a mark and words go with it. */
const MARK: Record<StageState, string> = { done: '✓', in_progress: '…', not_started: '○' };

/** The card's heading: "Your 2025 return" when the year is known, else "Your return". */
function ProgressTitle({ year }: Readonly<{ year: number | null | undefined }>) {
  const colors = useColors();
  const { t } = useI18n();
  const title = year ? fill(t('home.stagesFor'), { year: String(year) }) : t('home.stages');
  return (
    <Text
      variant="label"
      color={colors.textSecondary}
      accessibilityRole="header"
      aria-level={2}
      testID="home-progress-title"
    >
      {title}
    </Text>
  );
}

/** The server's reason sentence for a return ("Some questions are still unanswered."), when this app knows it. */
function ReasonLine({ state }: Readonly<{ state: ReturnState | undefined }>) {
  const colors = useColors();
  const { t } = useI18n();
  const key = reasonKey(state, (k) => (t(k as MessageKey) as string | undefined) !== undefined);
  if (!key) return null;
  const text = fill(t(key as MessageKey), { count: String(state?.reason.count ?? 0) });
  return (
    <Text variant="caption" color={colors.textSecondary} testID="home-progress-reason">
      {text}
    </Text>
  );
}

/** The five stages of the return with where each stands. Names and states come from the BFF's ids. */
export function HomeStages({
  stages,
  year,
  state,
}: Readonly<{
  stages: HomeData['stages'];
  /** The tax year of the return the stages describe, named in the heading. */
  year?: number | null;
  /** The server's word on that return: its reason sentence goes under the heading. */
  state?: ReturnState;
}>) {
  const colors = useColors();
  const { t } = useI18n();
  return (
    <Card testID="home-progress">
      <ProgressTitle year={year} />
      <ReasonLine state={state} />
      <View accessibilityRole="list" style={{ gap: space.sm }}>
        {stages.map((s) => (
          <View
            key={s.id}
            testID={`stage-${s.id}`}
            accessibilityRole="listitem"
            style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}
          >
            <Text
              variant="answer"
              color={s.state === 'done' ? colors.success : colors.textSecondary}
              testID={`stage-mark-${s.id}`}
            >
              {MARK[s.state]}
            </Text>
            <View style={{ flex: 1 }}>
              <Text variant="body">{t(`home.stage.${s.id}` as MessageKey)}</Text>
            </View>
            <Text variant="caption" color={colors.textSecondary} testID={`stage-state-${s.id}`}>
              {t(`home.state.${s.state}` as MessageKey)}
            </Text>
          </View>
        ))}
      </View>
    </Card>
  );
}

/** A return the server's stages do not describe (picked or just started here): its year, status and reason. */
function OtherReturnProgress({
  focus,
  state,
}: Readonly<{
  focus: CaseInfo;
  state: ReturnState | undefined;
}>) {
  const { t } = useI18n();
  const status = state?.status ?? focus.status;
  const word = (t(`history.status.${status}` as MessageKey) as string | undefined) ?? status;
  return (
    <Card testID="home-progress">
      <ProgressTitle year={focus.taxYear} />
      <Text variant="body" testID="home-progress-status">
        {fill(t('home.focusStatus'), { status: word })}
      </Text>
      <ReasonLine state={state} />
    </Card>
  );
}

/**
 * "Your 2025 return": the progress of the return Home is about (DM08). The five stages when it is the server's own
 * return (the stages are about that one); for another return its status and reason, never another year's stages.
 */
export function HomeProgress({
  home,
  focus,
}: Readonly<{ home: HomeData | null; focus: CaseInfo | null }>) {
  if (focus && !focusIsHomeCase(focus, home)) {
    return <OtherReturnProgress focus={focus} state={stateOf(home?.returns, focus.id)} />;
  }
  if (!home) return null;
  const own = home.case;
  const state = own ? stateOf(home.returns, own.id) : undefined;
  return (
    <HomeStages stages={home.stages} year={own?.taxYear ?? null} {...(state ? { state } : {})} />
  );
}
