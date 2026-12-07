/**
 * Labels for record statuses and actions (AX05). Keys are `<type>.status.<key>` and `<type>.action.<key>`, with a
 * generic `action.<key>` fallback; a key with no label is shown as itself by the client. Each firm service's AX item
 * adds its own entries here. Bulgarian first; both languages for every entry.
 */
export const RECORD_COPY: Record<string, { bg: string; en: string }> = {
  'action.edit': { bg: 'Редактиране', en: 'Edit' },
  'action.delete': { bg: 'Изтриване', en: 'Delete' },
  'action.archive': { bg: 'Архивиране', en: 'Archive' },
  'action.approve': { bg: 'Одобряване', en: 'Approve' },
  'action.sendback': { bg: 'Връщане за корекция', en: 'Send back' },
  'action.deactivate': { bg: 'Деактивиране', en: 'Deactivate' },
  'action.reactivate': { bg: 'Активиране отново', en: 'Reactivate' },
  'action.cancel': { bg: 'Отказ', en: 'Cancel' },
  'members.status.active': { bg: 'Активен', en: 'Active' },
  'members.status.inactive': { bg: 'Неактивен', en: 'Inactive' },
  'invites.status.open': { bg: 'Изпратена', en: 'Sent' },
  'invites.status.accepted': { bg: 'Приета', en: 'Accepted' },
  'invites.status.cancelled': { bg: 'Отменена', en: 'Cancelled' },
  'invites.status.expired': { bg: 'Изтекла', en: 'Expired' },
};
