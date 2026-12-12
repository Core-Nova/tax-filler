/**
 * Text of the desktop panel "Continue on your phone" (flag `documents.qr_handoff`). Merged into `messages` in
 * messages.ts. "ти", plain and calm. Drafts pending native review.
 */
export const handoffPanelMessages = {
  bg: {
    'handoff.open': 'Продължи на телефона',
    'handoff.title': 'Продължи на телефона',
    'handoff.step1': '1. Отвори камерата на телефона си.',
    'handoff.step2': '2. Насочи я към кода. Отвори връзката, която се появи.',
    'handoff.step3': '3. Влез със същия профил и снимай документите. Тук ще се покажат сами.',
    'handoff.qrLabel': 'QR код за отваряне на качването на телефона',
    'handoff.linkLabel': 'Ако камерата не чете кода, отвори тази връзка на телефона:',
    'handoff.expires': 'Кодът важи още {time}.',
    'handoff.expired': 'Кодът изтече. Покажи нов код.',
    'handoff.newCode': 'Нов код',
    'handoff.close': 'Затвори',
    'handoff.uploaded': 'Получихме документ от телефона. Списъкът е обновен.',
    'handoff.loading': 'Подготвяме кода.',
  },
  en: {
    'handoff.open': 'Continue on your phone',
    'handoff.title': 'Continue on your phone',
    'handoff.step1': '1. Open the camera on your phone.',
    'handoff.step2': '2. Point it at the code. Open the link that appears.',
    'handoff.step3':
      '3. Sign in with the same account and photograph your documents. They show up here by themselves.',
    'handoff.qrLabel': 'QR code that opens the upload on your phone',
    'handoff.linkLabel': 'If the camera cannot read the code, open this link on your phone:',
    'handoff.expires': 'The code works for another {time}.',
    'handoff.expired': 'The code has expired. Show a new code.',
    'handoff.newCode': 'New code',
    'handoff.close': 'Close',
    'handoff.uploaded': 'We received a document from your phone. The list is updated.',
    'handoff.loading': 'Preparing the code.',
  },
} as const;
