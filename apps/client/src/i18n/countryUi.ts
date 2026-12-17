/**
 * The country wording of the screens (CY18): the tax authority's name, the personal number's name and the numbers of
 * the forms. In the app this text comes from the jurisdiction's pack (`ui` in its `messages.yaml`, served by
 * `GET /api/v1/jurisdictions/{country}/{year}/ui`); what is below is the Bulgarian pack's wording as it stood when
 * the keys were collected, used until the pack's own arrives (offline, an older engine) and by tests. A pack may
 * replace only the keys named here (`countryUiKeys`). Neutral text stays in the other message files.
 */
export const countryUi = {
  bg: {
    'interview.outcomeNotAdvice':
      'Това не е правна консултация. Провери с НАП или със счетоводител.',
    'details.pid': 'ЕГН или ЛНЧ',
    'details.residence.hint': 'Нужно е за декларациите по образци 2005 и 2006.',
    'children.intro':
      'Декларацията по образец 2005 (и 2006 за дете с увреждане) се попълва от тези данни. Номерата се пазят защитени и не се записват никъде в явен вид.',
    'children.pid': 'ЕГН или ЛНЧ на детето',
    'children.birthDate.hint': 'ГГГГ-ММ-ДД или ДД.ММ.ГГГГ. Нужна е, когато детето има ЛНЧ.',
    'children.other.pid': 'ЕГН или ЛНЧ на другия родител',
    'spouse.pid': 'ЕГН или ЛНЧ на съпруга или съпругата',
    'prepared.notFiled': 'Тя не е подадена в НАП.',
    'error.invalid_egn': 'Провери номера: ЕГН или ЛНЧ е от 10 цифри.',
    'correction.markIntro':
      'Подаде ли декларацията в НАП? Отбележи го тук. След това тя се заключва и промени се правят с коригираща декларация.',
    'correction.markConfirm':
      'Сигурен ли си? Отбелязвай само декларация, която вече си подал в НАП. После тя не може да се променя.',
    'correction.notice':
      'Срокът за редовно подаване може да е изтекъл. Провери в НАП дали и как можеш да коригираш декларацията.',
  },
  en: {
    'interview.outcomeNotAdvice':
      'This is not legal advice. Check with the tax authority (NRA) or an accountant.',
    'details.pid': "Personal number (EGN or foreigner's number)",
    'details.residence.hint': 'Needed for the declarations on forms 2005 and 2006.',
    'children.intro':
      'The declaration on form 2005 (and 2006 for a child with a disability) is filled in from this. The numbers are kept sealed and are never stored in the clear.',
    'children.pid': "Child's EGN or foreigner number",
    'children.birthDate.hint':
      'YYYY-MM-DD or DD.MM.YYYY. Needed when the child has a foreigner number.',
    'children.other.pid': "Other parent's EGN or foreigner number",
    'spouse.pid': "Spouse's EGN or foreigner number",
    'prepared.notFiled': 'It has not been filed with the NRA.',
    'error.invalid_egn': 'Check the number: an EGN or foreigner number has 10 digits.',
    'correction.markIntro':
      'Have you filed the return with the NRA? Mark it here. It is then locked, and changes are made with a corrective return.',
    'correction.markConfirm':
      'Are you sure? Only mark a return you have already filed with the NRA. It cannot be changed afterwards.',
    'correction.notice':
      'The regular filing deadline may have passed. Check with the NRA whether and how you can correct the return.',
  },
} as const;

export type CountryUiKey = keyof (typeof countryUi)['bg'];

/** The keys a pack may replace. */
export const countryUiKeys: readonly string[] = Object.keys(countryUi.bg);

/** A pack's messages by language, then key, as the BFF serves them. */
export type PackUiMessages = Partial<Record<'bg' | 'en', Record<string, string>>>;

/** The pack's text for [key], when it has one for a key the app knows; otherwise nothing. */
export function packUiText(
  messages: PackUiMessages | undefined,
  lang: 'bg' | 'en',
  key: string,
): string | undefined {
  if (!countryUiKeys.includes(key)) return undefined;
  return messages?.[lang]?.[key];
}
