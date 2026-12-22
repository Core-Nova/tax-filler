import type { Api } from '../../../api/client';
import type { ReturnView } from '../model/returnSummary';

type Requester = Pick<Api, 'request'>;

/** Her return (AF60, `/api/portal/v1/return...`); tests pass a fake. */
export interface ReturnApi {
  view(): Promise<ReturnView>;
  /** She approves in person; `version` is the case version of the view (`If-Match`). */
  approve(version: number): Promise<void>;
  /** Her question to the firm: the text goes into the chat of her client group. */
  question(body: string): Promise<void>;
  /** Her own note of the day she paid (`YYYY-MM-DD`); not a payment. */
  paid(paidOn: string): Promise<void>;
}

const READ = { retries: 0 } as const;

export class HttpReturnApi implements ReturnApi {
  constructor(
    private readonly api: Requester,
    private readonly client?: string,
  ) {}

  private path(route: string): string {
    const base = `/api/portal/v1/return${route}`;
    return this.client ? `${base}?client=${encodeURIComponent(this.client)}` : base;
  }

  view() {
    return this.api.request<ReturnView>('GET', this.path(''), undefined, READ);
  }

  async approve(version: number) {
    await this.api.request<unknown>('POST', this.path('/approve'), undefined, {
      ifMatch: `"${String(version)}"`,
      retries: 0,
    });
  }

  async question(body: string) {
    await this.api.request<unknown>('POST', this.path('/question'), { body }, { retries: 0 });
  }

  async paid(paidOn: string) {
    await this.api.request<unknown>('POST', this.path('/paid'), { paidOn }, { retries: 0 });
  }
}
