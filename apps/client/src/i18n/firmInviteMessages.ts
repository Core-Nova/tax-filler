/**
 * Text for joining a firm with an invitation (AX14) and for the phone side of the document hand-off
 * (flag `documents.qr_handoff`). Merged into `messages` in messages.ts. The tone is "ти", plain and calm; no
 * exclamation marks. Drafts pending native review.
 */
export const firmInviteMessages = {
  bg: {
    'firmInvite.title': 'Покана към счетоводна къща',
    'firmInvite.intro':
      'Поканен си да се присъединиш към счетоводна къща. Като приемеш, ставаш член на екипа с ролите, които са ти дадени, и работното място на къщата се отваря.',
    'firmInvite.code': 'Код от поканата',
    'firmInvite.codeHint':
      'Идва с връзката в имейла. Ако си отворил връзката, кодът вече е тук. Не се показва в адреса на страницата.',
    'firmInvite.submit': 'Приеми поканата',
    'firmInvite.signIn': 'Влез, за да приемеш поканата.',
    'firmInvite.signInButton': 'Вход',
    'firmInvite.signInNote':
      'След входа отвори връзката от имейла отново. Влез с адреса, на който е изпратена поканата.',
    'firmInvite.doneTitle': 'Добре дошъл в екипа',
    'firmInvite.doneBody': 'Поканата е приета. Работното място на къщата е готово.',
    'firmInvite.doneLater':
      'Поканата е приета. Влез отново, за да се отвори работното място на къщата.',
    'firmInvite.open': 'Към работното място',
    'firmInvite.signInAgain': 'Влез отново',
    'firmInvite.home': 'Към началото',
    'error.already_member': 'Вече си член на тази къща.',
    'error.handoff_not_found':
      'Този код не работи: вече е използван, изтекъл е или е от друг профил. Покажи нов код на компютъра.',
    'documents.handoff.done': 'Продължаваш качването, започнато на компютъра.',
  },
  en: {
    'firmInvite.title': 'Invitation to an accounting firm',
    'firmInvite.intro':
      'You are invited to join an accounting firm. When you accept, you become a member of the team with the roles you were given, and the firm workspace opens.',
    'firmInvite.code': 'Invitation code',
    'firmInvite.codeHint':
      'It comes with the link in the email. If you opened the link, the code is already here. It is not shown in the page address.',
    'firmInvite.submit': 'Accept the invitation',
    'firmInvite.signIn': 'Sign in to accept the invitation.',
    'firmInvite.signInButton': 'Sign in',
    'firmInvite.signInNote':
      'After signing in, open the link from the email again. Sign in with the address the invitation was sent to.',
    'firmInvite.doneTitle': 'Welcome to the team',
    'firmInvite.doneBody': 'The invitation is accepted. The firm workspace is ready.',
    'firmInvite.doneLater': 'The invitation is accepted. Sign in again to open the firm workspace.',
    'firmInvite.open': 'To the workspace',
    'firmInvite.signInAgain': 'Sign in again',
    'firmInvite.home': 'Back to start',
    'error.already_member': 'You are already a member of this firm.',
    'error.handoff_not_found':
      'This code does not work: it was used, it ran out, or it belongs to another account. Show a new code on the computer.',
    'documents.handoff.done': 'You are continuing the upload started on the computer.',
  },
} as const;
