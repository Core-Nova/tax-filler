/**
 * Text of deleting one draft return (V49). Merged into `messages` in messages.ts. The tone is "ти", plain and calm, no
 * gendered forms. Drafts pending native review.
 */
export const caseDeletionMessages = {
  bg: {
    'caseDeletion.button': 'Изтрий тази декларация',
    'caseDeletion.buttonYear': 'Изтрий декларацията за {year} г.',
    'caseDeletion.title': 'Изтриване на декларацията за {year} г.',
    'caseDeletion.body':
      'Изтриват се и документите към нея, и подготвеното копие. Нищо не може да се възстанови.',
    'caseDeletion.filed':
      'Ако тази декларация вече е подадена в НАП, не я изтривай, а я отбележи като подадена („Подадох декларацията“ в прегледа).',
    'caseDeletion.download': 'Първо свали подготвеното копие',
    'caseDeletion.downloadOnWeb':
      'Подготвеното копие се сваля от уеб приложението. Свали го, преди да изтриеш декларацията.',
    'caseDeletion.confirm': 'Изтрий завинаги',
    'caseDeletion.done': 'Декларацията е изтрита.',
    'caseDeletion.error.case_changed':
      'Декларацията е променена междувременно. Провери и потвърди отново.',
    'caseDeletion.error.case_not_deletable':
      'Тази декларация вече не може да се изтрие: тя е одобрена, подадена или приключена.',
    'caseDeletion.error.case_held_by_workspace':
      'Тази декларация се води в работното пространство на счетоводител. Обърни се към него, за да я изтрие.',
    'caseDeletion.error.audit_unavailable':
      'В момента не можем да изтрием декларацията. Нищо не е изтрито, опитай след малко.',
  },
  en: {
    'caseDeletion.button': 'Delete this return',
    'caseDeletion.buttonYear': 'Delete the return for {year}',
    'caseDeletion.title': 'Delete the return for {year}',
    'caseDeletion.body':
      'Its documents and the prepared copy are deleted too. Nothing can be restored.',
    'caseDeletion.filed':
      'If this return was already filed with the NRA, do not delete it: mark it as filed instead (“I have filed this return” on the review).',
    'caseDeletion.download': 'Download the prepared copy first',
    'caseDeletion.downloadOnWeb':
      'The prepared copy is downloaded in the web app. Download it before you delete the return.',
    'caseDeletion.confirm': 'Delete for good',
    'caseDeletion.done': 'The return is deleted.',
    'caseDeletion.error.case_changed':
      'The return changed in the meantime. Check it and confirm again.',
    'caseDeletion.error.case_not_deletable':
      'This return can no longer be deleted: it is approved, filed or closed.',
    'caseDeletion.error.case_held_by_workspace':
      'This return is held in an accountant’s workspace. Ask the accountant to delete it.',
    'caseDeletion.error.audit_unavailable':
      'We cannot delete the return right now. Nothing was deleted; try again shortly.',
  },
};
