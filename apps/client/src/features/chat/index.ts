// Public pieces other features may use (feature-internals-are-private): chat lines, the chat state type, the live chat hook.
export { lineOf, sendable, threadOf } from './model/chatLines';
export type { ChatLine } from './model/chatLines';
export type { ChatState } from './model/types';
export { useLiveChat } from './hooks/useLiveChat';
export type { ChatSource } from './hooks/useLiveChat';
