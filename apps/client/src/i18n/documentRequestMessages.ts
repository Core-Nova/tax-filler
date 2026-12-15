/**
 * Text of document requests in the accountant network (N12): the accountant asks the client for documents while acting
 * for them; the client sees "Requested by your accountant" on the documents screen, uploads or says "I don't have
 * this". Merged into `messages` in messages.ts. The tone is "ти", plain and calm. Drafts pending native review.
 */
export const documentRequestMessages = {
  bg: {
    'requests.ask.title': 'Поискай документи',
    'requests.ask.intro': 'Отбележи какво ти трябва от клиента. Той ще го види в своите документи.',
    'requests.ask.open': 'Поискай документи',
    'requests.ask.note': 'Бележка (по желание)',
    'requests.ask.noteHint': 'До 200 знака, например от кой работодател.',
    'requests.ask.submit': 'Изпрати искането',
    'requests.ask.cancel': 'Затвори',
    'requests.ask.none': 'Отбележи поне един документ.',
    'requests.ask.long': 'Бележката е над 200 знака.',
    'requests.ask.sent': 'Изпратихме искането на клиента.',
    'requests.sent.title': 'Поискани документи',
    'requests.sent.withdraw': 'Оттегли искането',
    'requests.client.title': 'Поискани от твоя счетоводител',
    'requests.client.upload': 'Качи',
    'requests.client.dontHave': 'Нямам този документ',
    'requests.status.requested': 'Чака се',
    'requests.status.received': 'Получен',
    'requests.status.dismissed': 'Няма го',
    'requests.loadFailed': 'Не успяхме да заредим поисканите документи.',
    'error.delegate_required':
      'Само счетоводител, който работи за клиента, може да иска документи.',
    'error.not_requester': 'Само който е изпратил искането може да го оттегли.',
    'error.request_not_open': 'Това искане вече е затворено.',
    'error.request_item_not_open': 'Този документ вече не се чака.',
  },
  en: {
    'requests.ask.title': 'Ask for documents',
    'requests.ask.intro':
      'Tick what you need from the client. They will see it with their documents.',
    'requests.ask.open': 'Ask for documents',
    'requests.ask.note': 'Note (optional)',
    'requests.ask.noteHint': 'Up to 200 characters, for example which employer.',
    'requests.ask.submit': 'Send the request',
    'requests.ask.cancel': 'Close',
    'requests.ask.none': 'Tick at least one document.',
    'requests.ask.long': 'The note is over 200 characters.',
    'requests.ask.sent': 'We sent the request to the client.',
    'requests.sent.title': 'Documents you asked for',
    'requests.sent.withdraw': 'Withdraw the request',
    'requests.client.title': 'Requested by your accountant',
    'requests.client.upload': 'Upload',
    'requests.client.dontHave': "I don't have this",
    'requests.status.requested': 'Waiting',
    'requests.status.received': 'Received',
    'requests.status.dismissed': 'Not available',
    'requests.loadFailed': 'We could not load the requested documents.',
    'error.delegate_required': 'Only an accountant working for the client can ask for documents.',
    'error.not_requester': 'Only whoever sent the request can withdraw it.',
    'error.request_not_open': 'This request is already closed.',
    'error.request_item_not_open': 'This document is no longer requested.',
  },
} as const;
