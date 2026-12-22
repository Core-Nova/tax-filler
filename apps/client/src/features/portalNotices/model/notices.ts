import type { BffFirmApi } from '@taxfiller/api-types';

type Schemas = BffFirmApi.components['schemas'];

export type SentNotice = Schemas['PortalSentNotice'];
export type SentNotices = Schemas['PortalSentNotices'];
export type NoticeCatalogue = Schemas['PortalNoticeCatalogue'];
export type Channel = SentNotice['channels'][number]['channel'];

/** One page of the list; a full page may have an older one behind it. */
export const PAGE_SIZE = 20;
export const NOTICES_PATH = '/portal/notifications';
export const PORTAL_HOME = '/portal';

/** The page the next read starts after: the time of the last item shown (`before`). */
export const cursorOf = (items: readonly SentNotice[]): string | undefined => items.at(-1)?.at;

/** Whether an older page may exist. */
export const hasMore = (page: readonly SentNotice[]) => page.length >= PAGE_SIZE;

/** The key in plain words when neither the notice nor the catalogue has a text: `billing.invoice.issued` is "billing invoice issued". */
export const plainKey = (key: string) => key.replaceAll(/[._-]+/g, ' ').trim();

/** Title and text of a notice: its own, else the catalogue's, else the key in plain words. */
export function noticeText(
  notice: Pick<SentNotice, 'eventKey' | 'title' | 'body'>,
  catalogue: NoticeCatalogue | null,
): { title: string; body: string | null } {
  const entry = catalogue?.keys.find((k) => k.key === notice.eventKey);
  return {
    title: notice.title ?? entry?.title ?? plainKey(notice.eventKey),
    body: notice.body ?? entry?.body ?? null,
  };
}
