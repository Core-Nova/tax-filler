import { createPersistentStore } from '../../questionnaire/api/persistentStore';
import { ChatOutbox } from '../model/chatOutbox';

let outbox: ChatOutbox | undefined;

/** The device's one chat outbox, on the MB06 storage; created on first use. */
export function getChatOutbox(): ChatOutbox {
  outbox ??= new ChatOutbox(createPersistentStore());
  return outbox;
}

/** Replaces the outbox (tests give it an in-memory store). */
export function setChatOutbox(next: ChatOutbox | undefined): void {
  outbox = next;
}
