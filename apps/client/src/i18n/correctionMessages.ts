/**
 * Text of corrective returns (PV20): marking a return filed, correcting a filed return, the banner of a correction and
 * the deadline notice (`[verify deadline]`: the dates come from the rule pack and are not checked against the act).
 * Merged into `messages` in messages.ts. The tone is "ти", plain and calm. Drafts pending native review.
 */
export const correctionMessages = {
  bg: {
    'correction.markIntro':
      'Подаде ли декларацията в НАП? Отбележи го тук. След това тя се заключва и промени се правят с коригираща декларация.',
    'correction.mark': 'Подадох декларацията',
    'correction.markConfirm':
      'Сигурен ли си? Отбелязвай само декларация, която вече си подал в НАП. После тя не може да се променя.',
    'correction.markYes': 'Да, подадох я',
    'correction.cancel': 'Отказ',
    'correction.filed': 'Тази декларация е подадена и е заключена за промени.',
    'correction.start': 'Коригирай тази декларация',
    'correction.continue': 'Продължи корекцията',
    'correction.banner':
      'Това е коригираща декларация. Започнахме я с данните от подадената ти декларация.',
    'correction.openOriginal': 'Виж подадената декларация',
    'correction.notice':
      'Срокът за редовно подаване може да е изтекъл. Провери в НАП дали и как можеш да коригираш декларацията.',
    'correction.dates':
      'По правилата, които използваме (за проверка): до {deadline} нова декларация заменя подадената; до {limit} е разрешена една корекция.',
    'history.kind.correction_started': 'Започната корекция',
    'error.case_not_filed': 'Само подадена декларация може да се коригира.',
    'error.correction_already_open': 'Вече има започната корекция на тази декларация.',
    'error.not_latest_return': 'Коригирай последната подадена декларация за тази година.',
    'error.computation_missing':
      'Първо прегледай изчислението, после отбележи декларацията като подадена.',
  },
  en: {
    'correction.markIntro':
      'Have you filed the return with the NRA? Mark it here. It is then locked, and changes are made with a corrective return.',
    'correction.mark': 'I have filed this return',
    'correction.markConfirm':
      'Are you sure? Only mark a return you have already filed with the NRA. It cannot be changed afterwards.',
    'correction.markYes': 'Yes, I filed it',
    'correction.cancel': 'Cancel',
    'correction.filed': 'This return is filed and locked for changes.',
    'correction.start': 'Correct this return',
    'correction.continue': 'Continue the correction',
    'correction.banner':
      'This is a corrective return. We started it with the data of your filed return.',
    'correction.openOriginal': 'See the filed return',
    'correction.notice':
      'The regular filing deadline may have passed. Check with the NRA whether and how you can correct the return.',
    'correction.dates':
      'Under the rules we use (to be verified): until {deadline} a new return replaces the filed one; until {limit} one correction is allowed.',
    'history.kind.correction_started': 'Correction started',
    'error.case_not_filed': 'Only a filed return can be corrected.',
    'error.correction_already_open': 'A correction of this return is already open.',
    'error.not_latest_return': 'Correct the latest filed return of this year.',
    'error.computation_missing': 'Review the calculation first, then mark the return as filed.',
  },
} as const;
