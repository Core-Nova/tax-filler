/**
 * The lines for the problem codes of client approval by link (AC07). Merged into `messages` in messages.ts, apart from
 * the screens' own text (approvalLinkMessages.ts): errorText falls back to a general line for a code it does not find,
 * so a code must be there on every screen. Drafts pending native review.
 */
export const approvalLinkErrorMessages = {
  bg: {
    'error.approval_link_not_found': 'Не намерихме тази връзка. Провери адреса от имейла.',
    'error.approval_link_gone': 'Тази връзка вече не работи. Помоли счетоводителя си за нова.',
    'error.approval_link_used': 'По тази връзка вече е взето решение.',
    'error.approval_link_revoked':
      'Декларацията е променена след изпращането. Помоли счетоводителя си за нова връзка.',
    'error.approval_code_required': 'Първо въведи кода от имейла.',
    'error.code_invalid': 'Кодът не е верен. Провери го и опитай пак.',
    'error.code_expired': 'Кодът изтече. Поискай нов.',
    'error.code_rate_limited': 'Току-що ти изпратихме код. Изчакай минута.',
    'error.code_limit_reached':
      'Изпратихме всички кодове за тази връзка. Помоли счетоводителя си за нова.',
    'error.client_contact_missing': 'Клиентът няма имейл. Добави го в списъка с клиенти.',
    'error.custody_required': 'Влез в профила на клиента от списъка с клиенти.',
    'error.case_not_awaiting_approval': 'Първо изпрати декларацията на клиента за одобрение.',
  },
  en: {
    'error.approval_link_not_found':
      'We could not find this link. Check the address in the e-mail.',
    'error.approval_link_gone': 'This link no longer works. Ask your accountant for a new one.',
    'error.approval_link_used': 'A decision was already made with this link.',
    'error.approval_link_revoked':
      'The return changed after the link was sent. Ask your accountant for a new link.',
    'error.approval_code_required': 'Enter the code from the e-mail first.',
    'error.code_invalid': 'The code is not right. Check it and try again.',
    'error.code_expired': 'The code has expired. Ask for a new one.',
    'error.code_rate_limited': 'We just sent you a code. Wait a minute.',
    'error.code_limit_reached':
      'All codes for this link were sent. Ask your accountant for a new link.',
    'error.client_contact_missing': 'The client has no e-mail address. Add it in the client list.',
    'error.custody_required': "Open the client's account from the client list first.",
    'error.case_not_awaiting_approval': 'Send the return to the client for approval first.',
  },
} as const;
