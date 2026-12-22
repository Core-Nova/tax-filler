import type { RecordCall, RecordUpstream } from '../clients/records.js';
import type { Language } from '../models/records.js';
import type { UpstreamResponse } from '../upstream.js';
import type { PortalCaller, PortalOutcome } from './portal.js';

export interface PortalNoticeOptions {
  timeoutMs: number;
}

/** One channel of a sent notice: where it went, its delivery status and when that status was set. */
interface SentChannel {
  channel: string;
  status: string;
  at: string;
}

/** `PortalSentNotice` of bff-firm.yaml: what was sent to her, with the catalogue text of its key. */
interface PortalSentNotice {
  eventId: string;
  eventKey: string;
  at: string;
  readAt: string | null;
  read: boolean;
  /** The in-app copy's id (what mark-read takes); null when the notice had no in-app delivery. */
  inboxItemId: string | null;
  link: string;
  channels: SentChannel[];
  /** The catalogue text in her language; null when the catalogue could not be read. */
  title: string | null;
  body: string | null;
}

export interface PortalSentNotices {
  items: PortalSentNotice[];
  /** `catalogue` when the texts could not be read (the list still answers). */
  partial?: string[];
}

type Row = Record<string, unknown>;
const isRow = (value: unknown): value is Row => typeof value === 'object' && value !== null;
const ok = (res: UpstreamResponse) => res.status >= 200 && res.status < 300;

/** The catalogue texts by key (`NoticeCatalogue.keys`). */
function textsByKey(body: unknown): Map<string, { title: string; body: string }> {
  const texts = new Map<string, { title: string; body: string }>();
  const keys = isRow(body) && Array.isArray(body.keys) ? body.keys.filter(isRow) : [];
  for (const k of keys) {
    if (typeof k.key === 'string' && typeof k.title === 'string' && typeof k.body === 'string')
      texts.set(k.key, { title: k.title, body: k.body });
  }
  return texts;
}

function channelsOf(value: unknown): SentChannel[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter(isRow)
    .filter((c) => typeof c.channel === 'string' && typeof c.status === 'string')
    .map((c) => ({
      channel: c.channel as string,
      status: c.status as string,
      at: typeof c.at === 'string' ? c.at : '',
    }));
}

function noticeOf(
  item: Row,
  texts: Map<string, { title: string; body: string }>,
): PortalSentNotice | undefined {
  const { eventId, eventKey, at, link } = item;
  if (typeof eventId !== 'string' || typeof eventKey !== 'string') return undefined;
  if (typeof at !== 'string' || typeof link !== 'string') return undefined;
  const readAt = typeof item.readAt === 'string' ? item.readAt : null;
  const text = texts.get(eventKey);
  return {
    eventId,
    eventKey,
    at,
    readAt,
    read: readAt !== null,
    inboxItemId: typeof item.inboxItemId === 'string' ? item.inboxItemId : null,
    link,
    channels: channelsOf(item.channels),
    title: text?.title ?? null,
    body: text?.body ?? null,
  };
}

/**
 * The portal's Notifications page (AF61, flag `portal.notices_page`; notification-service answers 404 while off): what
 * was sent to her with each channel, its time and read state, and the catalogue text of its key in her language. Her own
 * token; delivery records carry no text and no address, so neither does anything the BFF logs.
 */
export class PortalNoticeService {
  constructor(
    private readonly upstream: RecordUpstream,
    private readonly options: PortalNoticeOptions,
  ) {}

  private call(token: string, call: Omit<RecordCall, 'timeoutMs'>) {
    return this.upstream.call('notification', token, {
      ...call,
      timeoutMs: this.options.timeoutMs,
    });
  }

  /** The catalogue of the contact audience in her language (`GET /v1/notifications/catalogue`). */
  catalogue(caller: PortalCaller, language: Language = caller.language): Promise<UpstreamResponse> {
    return this.call(caller.token, {
      method: 'GET',
      path: `/v1/notifications/catalogue?audience=contact&locale=${language}`,
      headers: {},
    });
  }

  /** Marks the in-app copy of a notice read (`POST /v1/notifications/inbox/{id}/read`, idempotent): 204. */
  markRead(caller: PortalCaller, inboxItemId: string): Promise<UpstreamResponse> {
    return this.call(caller.token, {
      method: 'POST',
      path: `/v1/notifications/inbox/${encodeURIComponent(inboxItemId)}/read`,
      headers: {},
    });
  }

  /** One page of what was sent to her (`before`: the `at` of the last item seen), with the catalogue texts. */
  async sent(
    caller: PortalCaller,
    page: { limit?: number | undefined; before?: string | undefined },
  ): Promise<PortalOutcome<PortalSentNotices>> {
    const query = new URLSearchParams({ limit: String(page.limit ?? 50) });
    if (page.before) query.set('before', page.before);
    const [sent, catalogue] = await Promise.all([
      this.call(caller.token, {
        method: 'GET',
        path: `/v1/notifications/sent?${query.toString()}`,
        headers: {},
      }),
      this.catalogue(caller).catch(() => undefined),
    ]);
    if (!ok(sent)) return { ok: false, response: sent };
    const texts = catalogue && ok(catalogue) ? textsByKey(catalogue.body) : undefined;
    const known = texts ?? new Map<string, { title: string; body: string }>();
    const items = isRow(sent.body) && Array.isArray(sent.body.items) ? sent.body.items : [];
    const value: PortalSentNotices = {
      items: items
        .filter(isRow)
        .map((item) => noticeOf(item, known))
        .filter((n): n is PortalSentNotice => n !== undefined),
    };
    if (!texts) value.partial = ['catalogue'];
    return { ok: true, value };
  }
}
