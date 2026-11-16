/** What the question screen shows around the question, derived from the server's step. */
import { localText } from '../../../interview/logic';
import type { Block, LocalText, Question, Step } from '../../../interview/types';

type Lang = 'bg' | 'en';

export interface Stage {
  title: string;
  /** 1-based position of the stage among the stages that apply to this return. */
  index: number;
  total: number;
}

/** The stage the question belongs to; falls back to the first block when none matches. */
export function stageOf(
  step: Pick<Step, 'blocks'>,
  question: Pick<Question, 'block'>,
  lang: Lang,
): Stage | undefined {
  const { blocks } = step;
  const at = blocks.findIndex((b) => b.key === question.block);
  const i = at >= 0 ? at : blocks.findIndex((b) => b.state === 'current');
  const block = blocks[i];
  if (!block) return undefined;
  return { title: localText(block.title, lang), index: i + 1, total: blocks.length };
}

/** "Доходи · 2 от 5" */
export function stageLine(stage: Stage, ofWord: string): string {
  return `${stage.title} · ${stage.index} ${ofWord} ${stage.total}`;
}

/** A return with nothing answered, on its first question: the guide greets the user. */
export function isNewReturn(step: Pick<Step, 'progress' | 'previous'>): boolean {
  return step.progress.answered === 0 && !step.previous;
}

function blockOf(step: Pick<Step, 'blocks'>, question: Pick<Question, 'block'>): Block | undefined {
  return step.blocks.find((b) => b.key === question.block);
}

/**
 * The guide's line above a question: the question's own, else the block's intro on the first
 * question of the block. Empty text counts as absent.
 */
export function guideLineFor(
  step: Pick<Step, 'blocks' | 'blockStart'>,
  question: Pick<Question, 'block' | 'guide'>,
  lang: Lang,
): string {
  const own = localText(question.guide, lang);
  if (own) return own;
  if (!step.blockStart) return '';
  const block: LocalText | undefined = blockOf(step, question)?.guide;
  return localText(block, lang);
}
