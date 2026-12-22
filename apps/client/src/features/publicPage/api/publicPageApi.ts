import type { Api } from '../../../api/client';
import type { PublicFirmPage } from '../model/publicPage';

type Requester = Pick<Api, 'request'>;

/** What the sign-up form sends (`FirmSignUpRequest`). */
export interface SignUpBody {
  email: string;
  password: string;
  displayName: string;
  acceptTerms: true;
  newsConsent?: boolean;
}

/** A firm's public page and the two ways in (AF56); tests pass a fake. */
export interface PublicPageApi {
  /** 404 `not_found` for an unknown address, a closed page or the flag off. */
  page(slug: string): Promise<PublicFirmPage>;
  /** Always the same 202 whether or not the address is known; 429 `rate_limited` with a wait. */
  signUp(slug: string, body: SignUpBody): Promise<void>;
  /** The address of the firm's open page by its id (the link of the sign-in-and-join mail); 404 without an open page. */
  slugOf(firmId: string): Promise<{ slug: string }>;
  /** For a signed-in account: 202 `pending`; 403 `email_not_verified`, 409 `already_member`. */
  join(slug: string, newsConsent: boolean): Promise<void>;
}

const base = (slug: string) => `/api/v1/firms/${encodeURIComponent(slug)}`;

/** The BFF routes over the app's request layer. */
export class HttpPublicPageApi implements PublicPageApi {
  constructor(private readonly api: Requester) {}

  page(slug: string) {
    return this.api.request<PublicFirmPage>('GET', base(slug), undefined, { retries: 0 });
  }

  slugOf(firmId: string) {
    return this.api.request<{ slug: string }>(
      'GET',
      `/api/v1/firms/by-id/${encodeURIComponent(firmId)}`,
      undefined,
      { retries: 0 },
    );
  }

  async signUp(slug: string, body: SignUpBody) {
    await this.api.request<unknown>('POST', `${base(slug)}/sign-up`, body, { retries: 0 });
  }

  async join(slug: string, newsConsent: boolean) {
    await this.api.request<unknown>('POST', `${base(slug)}/join`, { newsConsent }, { retries: 0 });
  }
}
