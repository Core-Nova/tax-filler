// Public pieces other features may use (feature-internals-are-private): chunked text, the
// offline answer queue's retry rule, save timing and connectivity.
export { isRetryable } from './model/answerQueue';
export { ChunkedText, byteLength } from './model/chunkedStore';
export type { ChunkDiagnostic } from './model/chunkedStore';
export { RETRY_EVERY_MS } from './model/saveStatus';
export { subscribeOnline } from './api/connectivity';
export { createPersistentStore } from './api/persistentStore';
export { subscribeConnection } from './api/connectivity';
export { chooseCase, chosenCase, dropCase, unchooseCase } from './model/stepMemory';
export { getAnswerQueue } from './api/answerQueueInstance';
