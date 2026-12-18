/**
 * Pure helpers of the questionnaire frame (tablet and desktop): which layout a width gets and the
 * stage list built from the step's blocks. No React, no I/O.
 */
import { localText } from '../../../interview/logic';
import type { Block, Step } from '../../../interview/types';
import { breakpoints, size, space } from '../../../theme/tokens';

/** Space between the three columns of the desktop frame. */
export const FRAME_GAP = space.xl;

/** Widest the desktop frame gets: stage list, a 640 question column, side panel, two gaps, edges. */
export const FRAME_MAX =
  size.stageList + size.contentWidth + size.sidePanel + 2 * FRAME_GAP + 2 * size.screenPadding;

export type FrameMode = 'phone' | 'tablet' | 'desktop';

/** Under 600 the phone layout; 600 to 1167 one centred column (stage drawer); from 1168 three columns. */
export function frameModeFor(width: number): FrameMode {
  if (width >= breakpoints.frame) return 'desktop';
  return width >= breakpoints.tablet ? 'tablet' : 'phone';
}

export interface StageEntry {
  key: string;
  title: string;
  state: Block['state'];
  /** Question key that opens this stage, only for a done stage whose first question is known. */
  openAt?: string;
}

/**
 * One entry per stage of the step, in order. `openAt` is looked up only for done stages: a stage
 * is a link when the app has seen one of its questions in this session, otherwise it is text.
 */
export function stageEntries(
  step: Pick<Step, 'blocks'>,
  lang: 'bg' | 'en',
  firstQuestionOf: (blockKey: string) => string | undefined,
): StageEntry[] {
  return step.blocks.map((b) => {
    const openAt = b.state === 'done' ? firstQuestionOf(b.key) : undefined;
    const entry: StageEntry = { key: b.key, title: localText(b.title, lang), state: b.state };
    return openAt ? { ...entry, openAt } : entry;
  });
}
