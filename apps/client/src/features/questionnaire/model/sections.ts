/**
 * The "section done" screen between two blocks, derived from the server's step only: the step
 * says a question starts a block (`blockStart`), how many questions are answered, and the state
 * of every block. No block or question key is known here.
 */
import type { Block, Question, Step } from '../../../interview/types';

/** The block the person has just finished: the last `done` block before the question's block. */
export function finishedBlock(
  step: Pick<Step, 'blocks'>,
  question: Pick<Question, 'block'>,
): Block | undefined {
  const at = step.blocks.findIndex((b) => b.key === question.block);
  if (at <= 0) return undefined;
  return [...step.blocks.slice(0, at)].reverse().find((b) => b.state === 'done');
}

/** The block of the question that opens the next section. */
export function blockOfQuestion(
  step: Pick<Step, 'blocks'>,
  question: Pick<Question, 'block'>,
): Block | undefined {
  return step.blocks.find((b) => b.key === question.block);
}

/**
 * Show the break before this question? Only on the first question of a block, after something was
 * answered, when a block was just finished, and not again once the person has seen it. Never on a
 * question that already has an answer: the person has been there (Back, or a reload), so the break
 * would only stand in the way.
 */
export function showsSectionBreak(
  step: Pick<Step, 'blocks' | 'blockStart' | 'progress'>,
  question: Pick<Question, 'key' | 'block'>,
  seen: (key: string) => boolean,
  answered = false,
): boolean {
  if (step.blockStart !== true || step.progress.answered <= 0 || answered) return false;
  if (seen(question.key)) return false;
  return finishedBlock(step, question) !== undefined;
}
