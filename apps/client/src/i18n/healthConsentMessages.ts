/**
 * Text of the health-data consent (V13, Art. 9(2)(a) GDPR): the step before a disability question, the details form and
 * the account page. Merged into `messages` in messages.ts. DRAFT wording, to be reviewed by counsel [verify]. Tone "ти".
 */
export const healthConsentMessages = {
  bg: {
    'healthConsent.title': 'Данни за увреждане',
    'healthConsent.what':
      'Следващият въпрос е за увреждане. Това са данни за здравето ти и ги използваме само ако ни позволиш.',
    'healthConsent.why':
      'Използваме ги само за да приложим данъчните облекчения за хора с увреждания. Не ги ползваме за друго.',
    'healthConsent.withdraw':
      'Можеш да оттеглиш съгласието по всяко време от страницата на профила. Тогава изтриваме тези отговори от декларациите ти, които още не са подадени, и изготвените им копия. Качените документи остават, докато не ги изтриеш.',
    'healthConsent.agree': 'Съгласен съм',
    'healthConsent.decline': 'Не, продължи без това',
    'healthConsent.declineNote':
      'Ако продължиш без съгласие, отговаряме на въпроса с „не“ и облекчението за увреждане няма да бъде приложено. Можеш да се върнеш и да дадеш съгласие по-късно.',
    'healthConsent.saving': 'Записваме съгласието…',
    'healthConsent.loading': 'Зареждаме…',
    'healthConsent.loadFailed': 'Не успяхме да проверим съгласието.',
    'healthConsent.ownerOnly':
      'Съгласието за данни за здравето го дава само титулярът на профила, лично. Като представител не можеш да го дадеш.',
    'healthConsent.ownerOnlyNote':
      'Можеш да продължиш без тези данни (облекчението за увреждане няма да бъде приложено) или да помолиш клиента да даде съгласие от своя профил.',
    'error.health_consent_required':
      'За този отговор е нужно съгласие за данни за здравето. Дай го или продължи без него.',
    'consents.purpose.health_data': 'Данни за здравето (увреждане)',
    'consents.health.description':
      'Питаме за увреждане само за да приложим облекченията за хора с увреждания. Можеш да откажеш и да подадеш декларацията без тях.',
    'consents.health.withdrawTitle': 'Да оттеглим ли съгласието?',
    'consents.health.withdrawWarning':
      'Оттеглянето изтрива отговорите за увреждане от подадените ти още не декларации. Такава декларация се връща в състояние „в процес“ и облекчението няма да бъде приложено, докато не дадеш съгласие отново. Изготвеното ѝ копие също се изтрива. Ако декларацията вече е подадена в НАП, отбележи го тук, преди да оттеглиш съгласието. Качените документи остават, докато не ги изтриеш.',
    'consents.health.withdrawConfirm': 'Оттегли и изтрий данните',
    'details.healthConsentSaved': 'Съгласието е записано. Запази данните отново.',
  },
  en: {
    'healthConsent.title': 'Disability information',
    'healthConsent.what':
      'The next question is about a disability. That is health data about you, and we use it only if you allow it.',
    'healthConsent.why':
      'We use it only to apply the tax reliefs for people with disabilities. We do not use it for anything else.',
    'healthConsent.withdraw':
      'You can withdraw your consent at any time on the account page. We then delete these answers from your returns that are not filed yet, and their prepared copies. Uploaded documents stay until you delete them.',
    'healthConsent.agree': 'I agree',
    'healthConsent.decline': 'No, continue without',
    'healthConsent.declineNote':
      'If you continue without consent, we answer the question with "no" and the disability relief will not be applied. You can come back and give consent later.',
    'healthConsent.saving': 'Saving your consent…',
    'healthConsent.loading': 'Loading…',
    'healthConsent.loadFailed': 'We could not check your consent.',
    'healthConsent.ownerOnly':
      'Only the owner of the account can give consent for health data, in person. Acting for someone, you cannot give it.',
    'healthConsent.ownerOnlyNote':
      'You can continue without this data (the disability relief will not be applied) or ask the client to give consent from their own account.',
    'error.health_consent_required':
      'This answer needs consent for health data. Give it, or continue without it.',
    'consents.purpose.health_data': 'Health data (disability)',
    'consents.health.description':
      'We ask about a disability only to apply the reliefs for people with disabilities. You can say no and file without them.',
    'consents.health.withdrawTitle': 'Withdraw your consent?',
    'consents.health.withdrawWarning':
      'Withdrawing deletes the disability answers of your returns that are not filed yet. Such a return goes back to in progress, and the relief is not applied until you give consent again. Its prepared copy is deleted too. If you have already filed the return with the NRA, mark it as filed here before you withdraw. Uploaded documents stay until you delete them.',
    'consents.health.withdrawConfirm': 'Withdraw and delete the data',
    'details.healthConsentSaved': 'Your consent is saved. Save your details again.',
  },
} as const;
