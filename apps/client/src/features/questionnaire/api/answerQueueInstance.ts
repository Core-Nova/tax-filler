import { AnswerQueue } from '../model/answerQueue';
import { createPersistentStore } from './persistentStore';

let queue: AnswerQueue | undefined;

/** The device's one queue, on the platform storage; created on first use. */
export function getAnswerQueue(): AnswerQueue {
  queue ??= new AnswerQueue(createPersistentStore());
  return queue;
}

/** Replaces the queue (tests give it an in-memory store). */
export function setAnswerQueue(next: AnswerQueue | undefined): void {
  queue = next;
}
