/**
 * Text of live chat (AF15) on both sides: a message still on the device (sending, waiting for the connection, not
 * sent), "seen", the unread badge and the firm's client chat card. Merged into `messages` in messages.ts. Tone: "ти" for
 * the portal, plain and calm.
 */
export const chatMessages = {
  bg: {
    'chat.sending': 'Изпраща се…',
    'chat.waiting': 'Чака връзка. Ще се изпрати само.',
    'chat.failed': 'Не е изпратено.',
    'chat.retry': 'Опитай пак',
    'chat.remove': 'Премахни',
    'chat.seen': 'Видяно',
    'chat.unread': '{n} непрочетени',
    'chat.firm.title': 'Чат с клиента',
    'chat.firm.write': 'Съобщение до клиента',
    'chat.firm.empty': 'Още няма съобщения с този клиент.',
  },
  en: {
    'chat.sending': 'Sending…',
    'chat.waiting': 'Waiting for a connection. It will be sent by itself.',
    'chat.failed': 'Not sent.',
    'chat.retry': 'Try again',
    'chat.remove': 'Remove',
    'chat.seen': 'Seen',
    'chat.unread': '{n} unread',
    'chat.firm.title': 'Chat with the client',
    'chat.firm.write': 'Message to the client',
    'chat.firm.empty': 'No messages with this client yet.',
  },
} as const;
