/**
 * Text of client approval by one-time link (AC07, flag `accountant.client_approval_link`): the client's page
 * `/approve/<token>` and the accountant's panel on the review. Loaded with those screens (approvalLinkCatalog.ts); the
 * lines for problem codes are in approvalLinkErrorMessages.ts. "ти", plain and calm. Drafts pending native review.
 */
export const approvalLinkMessages = {
  bg: {
    'approvalLink.title': 'Одобри декларацията си',
    'approvalLink.intro':
      'Счетоводителят ти подготви данъчната ти декларация. За да я видиш, ще ти изпратим код на същия имейл.',
    'approvalLink.opening': 'Отваряме връзката.',
    'approvalLink.sendCode': 'Изпрати ми код',
    'approvalLink.haveCode': 'Вече имам код',
    'approvalLink.codeTitle': 'Въведи кода',
    'approvalLink.codeIntro': 'Изпратихме ти 6-цифрен код по имейл. Важи 10 минути.',
    'approvalLink.code': 'Код от имейла',
    'approvalLink.verify': 'Продължи',
    'approvalLink.resend': 'Изпрати нов код',
    'approvalLink.reviewTitle': 'Провери декларацията',
    'approvalLink.year': 'Данъчна година {year}',
    'approvalLink.result.refund': 'Получаваш обратно',
    'approvalLink.result.pay': 'Доплащаш',
    'approvalLink.result.zero': 'Нищо за доплащане или връщане',
    'approvalLink.notAdvice':
      'Сумите са изчислени от данните, които счетоводителят ти въведе. Ако нещо не е вярно, откажи и напиши защо.',
    'approvalLink.approve': 'Одобрявам',
    'approvalLink.decline': 'Не одобрявам',
    'approvalLink.reason': 'Какво трябва да се поправи?',
    'approvalLink.reasonHint': 'До 500 знака. Счетоводителят ще го види.',
    'approvalLink.declineSend': 'Изпрати отказа',
    'approvalLink.cancel': 'Назад',
    'approvalLink.approved':
      'Благодарим. Одобри декларацията и счетоводителят ти може да я подаде.',
    'approvalLink.declined':
      'Изпратихме причината на счетоводителя ти. Той ще поправи декларацията.',
    'approvalLink.gone':
      'Тази връзка вече не работи: използвана е, изтекла е или декларацията е променена. Помоли счетоводителя си за нова.',
    'approvalLink.panelTitle': 'Одобрение от клиента по имейл',
    'approvalLink.send': 'Изпрати връзка за одобрение',
    'approvalLink.sendAgain': 'Изпрати нова връзка',
    'approvalLink.state.none': 'Клиентът още не е получил връзка за одобрение.',
    'approvalLink.state.open': 'Връзката е изпратена и чака клиента.',
    'approvalLink.state.used': 'Клиентът отвори връзката с кода, но още не е решил.',
    'approvalLink.state.revoked': 'Връзката е заменена с по-нова.',
    'approvalLink.state.locked': 'Връзката е спряна след грешни кодове.',
    'approvalLink.state.expired': 'Връзката изтече.',
    'approvalLink.state.stale': 'Връзката е за по-стара версия на декларацията.',
  },
  en: {
    'approvalLink.title': 'Approve your tax return',
    'approvalLink.intro':
      'Your accountant prepared your tax return. To see it, we will send a code to the same e-mail address.',
    'approvalLink.opening': 'Opening the link.',
    'approvalLink.sendCode': 'Send me a code',
    'approvalLink.haveCode': 'I already have a code',
    'approvalLink.codeTitle': 'Enter the code',
    'approvalLink.codeIntro': 'We sent you a 6-digit code by e-mail. It works for 10 minutes.',
    'approvalLink.code': 'Code from the e-mail',
    'approvalLink.verify': 'Continue',
    'approvalLink.resend': 'Send a new code',
    'approvalLink.reviewTitle': 'Check the return',
    'approvalLink.year': 'Tax year {year}',
    'approvalLink.result.refund': 'You get back',
    'approvalLink.result.pay': 'You pay',
    'approvalLink.result.zero': 'Nothing to pay or get back',
    'approvalLink.notAdvice':
      'The amounts come from the data your accountant entered. If something is wrong, decline and say why.',
    'approvalLink.approve': 'I approve',
    'approvalLink.decline': 'I do not approve',
    'approvalLink.reason': 'What needs fixing?',
    'approvalLink.reasonHint': 'Up to 500 characters. Your accountant will see it.',
    'approvalLink.declineSend': 'Send',
    'approvalLink.cancel': 'Back',
    'approvalLink.approved': 'Thank you. You approved the return and your accountant can file it.',
    'approvalLink.declined': 'We sent the reason to your accountant, who will fix the return.',
    'approvalLink.gone':
      'This link no longer works: it was used, it expired or the return changed. Ask your accountant for a new one.',
    'approvalLink.panelTitle': 'Client approval by e-mail',
    'approvalLink.send': 'Send the approval link',
    'approvalLink.sendAgain': 'Send a new link',
    'approvalLink.state.none': 'The client has not been sent an approval link yet.',
    'approvalLink.state.open': 'The link was sent and waits for the client.',
    'approvalLink.state.used': 'The client opened the link with the code but has not decided yet.',
    'approvalLink.state.revoked': 'The link was replaced by a newer one.',
    'approvalLink.state.locked': 'The link was stopped after wrong codes.',
    'approvalLink.state.expired': 'The link has expired.',
    'approvalLink.state.stale': 'The link is for an older version of the return.',
  },
} as const;
