import type { Api } from '../../../api/client';
import { PAGE_SIZE, type NoticeCatalogue, type SentNotices } from '../model/notices';

type Requester = Pick<Api, 'request'>;

/** What was sent to her (AF61, `/api/portal/v1/notifications`); tests pass a fake. */
export interface NoticesApi {
  /** Newest first; `before` is the `at` of the last item of the page before. */
  sent(before?: string): Promise<SentNotices>;
  catalogue(): Promise<NoticeCatalogue>;
}

const READ = { retries: 0 } as const;

export class HttpNoticesApi implements NoticesApi {
  constructor(private readonly api: Requester) {}

  sent(before?: string) {
    const query = new URLSearchParams({ limit: String(PAGE_SIZE) });
    if (before) query.set('before', before);
    return this.api.request<SentNotices>(
      'GET',
      `/api/portal/v1/notifications?${query.toString()}`,
      undefined,
      READ,
    );
  }

  catalogue() {
    return this.api.request<NoticeCatalogue>(
      'GET',
      '/api/portal/v1/notifications/catalogue',
      undefined,
      READ,
    );
  }
}
