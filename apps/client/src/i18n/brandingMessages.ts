/**
 * Text of the client portal's branding and entity switcher (AF27): the switcher label in the portal header, the
 * firm's branding card under More (name, accent colour with its contrast, logo) and the invitation landing's line.
 * Merged into `messages` in messages.ts. Problem keys are built at run time (`firm.brand.problem.<code>`) and read
 * through `copy()`.
 */
export const brandingMessages = {
  bg: {
    'portal.entity.label': 'Фирма или лице',
    'portalInvite.from': 'Покана от {firm}',
    'firm.brand.title': 'Вид на клиентския портал',
    'firm.brand.note':
      'Клиентите виждат името, логото и цвета в портала и на страницата с поканата.',
    'firm.brand.name': 'Име за клиентите',
    'firm.brand.colour': 'Основен цвят (#rrggbb)',
    'firm.brand.contrast': 'Контраст на текста: {ratio}:1',
    'firm.brand.contrastLow':
      'Текстът върху този цвят не се чете достатъчно добре (нужно е поне 4,5:1). Избери по-тъмен или по-светъл цвят.',
    'firm.brand.save': 'Запази',
    'firm.brand.saved': 'Запазено.',
    'firm.brand.logo': 'Лого',
    'firm.brand.logoNote': 'PNG или JPEG до 100 KB, най-много 2048 пиксела на страна.',
    'firm.brand.logoPick': 'Избери лого',
    'firm.brand.logoRemove': 'Премахни логото',
    'firm.brand.preview': 'Така изглежда заглавието на портала',
    'firm.brand.problem.low_contrast':
      'Текстът върху този цвят не се чете достатъчно добре. Избери друг цвят.',
    'firm.brand.problem.too_large': 'Логото е твърде голямо (до 100 KB и 2048 пиксела).',
    'firm.brand.problem.type_mismatch': 'Файлът не е PNG или JPEG.',
    'firm.brand.problem.unsupported_type': 'Приемаме само PNG или JPEG.',
    'firm.brand.problem.generic': 'Не успяхме да запазим. Опитай пак.',
  },
  en: {
    'portal.entity.label': 'Company or person',
    'portalInvite.from': 'Invitation from {firm}',
    'firm.brand.title': 'Client portal look',
    'firm.brand.note':
      'Clients see the name, logo and colour in the portal and on the invitation page.',
    'firm.brand.name': 'Name clients see',
    'firm.brand.colour': 'Accent colour (#rrggbb)',
    'firm.brand.contrast': 'Text contrast: {ratio}:1',
    'firm.brand.contrastLow':
      'Text on this colour is not readable enough (at least 4.5:1 is needed). Choose a darker or lighter colour.',
    'firm.brand.save': 'Save',
    'firm.brand.saved': 'Saved.',
    'firm.brand.logo': 'Logo',
    'firm.brand.logoNote': 'PNG or JPEG up to 100 KB, at most 2048 pixels a side.',
    'firm.brand.logoPick': 'Choose a logo',
    'firm.brand.logoRemove': 'Remove the logo',
    'firm.brand.preview': 'This is how the portal header looks',
    'firm.brand.problem.low_contrast':
      'Text on this colour is not readable enough. Choose another colour.',
    'firm.brand.problem.too_large': 'The logo is too large (up to 100 KB and 2048 pixels).',
    'firm.brand.problem.type_mismatch': 'The file is not a PNG or JPEG.',
    'firm.brand.problem.unsupported_type': 'Only PNG or JPEG is accepted.',
    'firm.brand.problem.generic': 'It was not saved. Try again.',
  },
} as const;
