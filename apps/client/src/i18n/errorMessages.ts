/**
 * Text for every reason the permission check gives for a refusal (the `code` of a 403, the
 * catalogue's `denyReasons` in contracts/permissions/catalogue.yaml) and the BFF's own
 * `csrf_token_invalid`. One map for the whole app: screens show these through `errorText(code)`.
 * The type below fails to compile when the contract gains a reason this map does not cover.
 * Merged into `messages` in messages.ts. The tone is "ти", plain and calm.
 */
import type { ForbiddenCode } from '@taxfiller/api-types';

type ForbiddenKey = `error.${ForbiddenCode}`;

const bg = {
  'error.not_found': 'Не намерихме това.',
  'error.permission_missing': 'Нямаш права за това действие.',
  'error.grant_country_mismatch': 'Достъпът ти не важи за тази държава.',
  'error.slot_limit_reached': 'Използва всички места за клиенти този сезон.',
  'error.jurisdiction_not_open': 'Тази година още не е отворена за декларации.',
  'error.tier_required': 'Това е достъпно само за счетоводни профили.',
  'error.workspace_mismatch': 'Това не е в избраното работно пространство.',
  'error.owner_in_person_required': 'Това може да го направи само собственикът на профила.',
  'error.second_factor_required': 'Влез отново с код от приложението за удостоверяване.',
  'error.grant_expired': 'Достъпът ти до тази декларация е изтекъл или е отнет.',
  'error.grant_year_mismatch': 'Достъпът ти не включва тази данъчна година.',
  'error.staff_role_required': 'Това е само за служители на платформата.',
  'error.staff_client_required': 'Служебните действия се правят само в административния панел.',
  'error.break_glass_required': 'Поддръжката вижда тези данни само при отворен случай.',
  'error.case_locked':
    'Декларацията е подадена и вече не може да се променя. За промяна започни коригираща декларация.',
  // Firm workspace (AX01); drafts from the design doc tab "UI 6 · Copy", pending native review.
  'error.member_inactive': 'Достъпът ти до тази фирма е спрян. Обърни се към партньор.',
  'error.partner_only': 'Само партньор може да направи това.',
  'error.reviewer_must_differ': 'Проверяващият трябва да е друг човек, не изготвилият.',
  // AF33: no valid power of attorney to file for this entity
  'error.filer_not_authorised':
    'Нямаш валидно пълномощно да подаваш за този клиент. Провери регистъра на пълномощните.',
  // N01: the request to work as an accountant is not approved (yet)
  'error.accountant_not_verified':
    'Първо трябва да станеш проверен счетоводител. Изпрати заявка от „Профил и поверителност“.',
  'error.csrf_token_invalid': 'Сесията трябва да се опресни. Зареди страницата отново.',
} as const satisfies Record<ForbiddenKey, string>;

const en = {
  'error.not_found': 'We could not find this.',
  'error.permission_missing': 'You do not have permission to do this.',
  'error.grant_country_mismatch': 'Your access does not cover this country.',
  'error.slot_limit_reached': 'You have used all your client places this season.',
  'error.jurisdiction_not_open': 'This year is not open for returns yet.',
  'error.tier_required': 'This is only available to accountant accounts.',
  'error.workspace_mismatch': 'This is not in the chosen workspace.',
  'error.owner_in_person_required': 'Only the owner of the account can do this.',
  'error.second_factor_required': 'Sign in again with a code from your authenticator app.',
  'error.grant_expired': 'Your access to this return has ended or was withdrawn.',
  'error.grant_year_mismatch': 'Your access does not cover this tax year.',
  'error.staff_role_required': 'This is for platform staff only.',
  'error.staff_client_required': 'Staff actions are only available in the admin panel.',
  'error.break_glass_required': 'Support can see this data only in an open support case.',
  'error.case_locked':
    'The return is filed and can no longer be changed. To change it, start a corrective return.',
  'error.member_inactive': 'Your access to this firm was turned off. Ask a partner.',
  'error.partner_only': 'Only a partner can do this.',
  'error.reviewer_must_differ': 'The reviewer must be someone other than the preparer.',
  'error.filer_not_authorised':
    'You have no valid power of attorney to file for this client. Check the authorities register.',
  'error.accountant_not_verified':
    'You need to be a verified accountant first. Send a request from "Account and privacy".',
  'error.csrf_token_invalid': 'Your session needs a refresh. Reload the page.',
} as const satisfies Record<ForbiddenKey, string>;

export const errorMessages = { bg, en };
