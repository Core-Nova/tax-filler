import type { RecordUpstream } from '../clients/records.js';
import {
  SIGNUPS_PER_EMAIL,
  SLUG_PATTERN,
  publicPageOf,
  registrationOf,
  type PublicFirmPage,
  type SignUpForm,
} from '../models/publicPage.js';
import type { RateLimiter } from '../rateLimit.js';
import type { UpstreamResponse } from '../upstream.js';
import type { PortalOutcome } from './portal.js';

export interface PublicPageOptions {
  timeoutMs: number;
}

/** The answer of a sign-up: always the same 202 unless the form itself is refused (400) or the page is not open (404). */
const SIGNUP_SENT: UpstreamResponse = { status: 202, body: { status: 'verification_sent' } };

/** The identity codes of a refused form the person can fix; any other refusal is 502, never a hint about the address. */
const FORM_CODES = new Set(['weak_password', 'terms_not_accepted', 'invalid_origin']);

const ok = (res: UpstreamResponse) => res.status >= 200 && res.status < 300;
const notFound: UpstreamResponse = {
  status: 404,
  body: {
    type: 'https://taxfiller.example/problems/not_found',
    title: 'Not found',
    status: 404,
    code: 'not_found',
  },
};

/** A problem the BFF answers itself, in the shape `passThrough` relays unchanged. */
function ownProblem(status: number, code: string, title: string): UpstreamResponse {
  return {
    status,
    body: { type: `https://taxfiller.example/problems/${code}`, title, status, code },
  };
}

function formRefusal(res: UpstreamResponse): UpstreamResponse {
  const code = (res.body as { code?: unknown } | undefined)?.code;
  if (res.status === 400 && typeof code === 'string' && FORM_CODES.has(code)) {
    return ownProblem(400, code, 'Some fields are not valid');
  }
  if (res.status === 400) return ownProblem(400, 'validation_failed', 'Some fields are not valid');
  return ownProblem(502, 'upstream_error', 'Please try again');
}

/**
 * A firm's public page and joining it (AF56). The page is practice-service's tokenless read (404 alike for an unknown
 * address, a closed page and a firm with the flags off: practice-service decides `portal.public_page` for the firm, and
 * `signUpOpen` carries `portal.self_signup`). The sign-up goes to identity-service with the page as `origin`, the
 * browser's address in `X-Client-Ip` and no token; the self-join with her own token. Nothing typed is logged.
 */
export class PublicPageService {
  constructor(
    private readonly upstream: RecordUpstream,
    private readonly limiter: RateLimiter,
    private readonly options: PublicPageOptions,
  ) {}

  /** The open page at `slug`, field by field; practice's 404 passes on. */
  async page(slug: string): Promise<PortalOutcome<PublicFirmPage>> {
    const res = await this.upstream.call('practice', '', {
      method: 'GET',
      path: `/v1/public/firms/${encodeURIComponent(slug)}`,
      headers: {},
      timeoutMs: this.options.timeoutMs,
    });
    if (!ok(res)) return { ok: false, response: res };
    const page = publicPageOf(res.body);
    return page ? { ok: true, value: page } : { ok: false, response: { status: 502, body: {} } };
  }

  /**
   * The address of a firm's open page by the firm's id (practice `GET /v1/public/firms/by-id/{firmId}`, tokenless), for
   * identity's "sign in and join" link; practice's 404 passes on (unknown firm, closed page, flags off).
   */
  async slugOf(firmId: string): Promise<PortalOutcome<{ slug: string }>> {
    const res = await this.upstream.call('practice', '', {
      method: 'GET',
      path: `/v1/public/firms/by-id/${encodeURIComponent(firmId)}`,
      headers: {},
      timeoutMs: this.options.timeoutMs,
    });
    if (!ok(res)) return { ok: false, response: res };
    const slug = (res.body as { slug?: unknown } | undefined)?.slug;
    return typeof slug === 'string' && SLUG_PATTERN.test(slug)
      ? { ok: true, value: { slug } }
      : { ok: false, response: { status: 502, body: {} } };
  }

  /**
   * A sign-up from the page: 404 when the page is not open or its sign-up is closed; otherwise identity's answer, the
   * same 202 whether or not the address is known. Over the per-address limit nothing is sent and the answer is the same.
   */
  async signUp(
    slug: string,
    form: SignUpForm,
    from: { clientIp: string; channel: 'web' | 'app' },
  ): Promise<UpstreamResponse> {
    const page = await this.page(slug);
    if (!page.ok) return page.response;
    if (!page.value.signUpOpen) return notFound;
    const { name, limit, windowSeconds } = SIGNUPS_PER_EMAIL;
    const typed = await this.limiter.hit(name, form.email.toLowerCase(), limit, windowSeconds);
    if (!typed.allowed) return SIGNUP_SENT;
    const res = await this.upstream.call('identity', '', {
      method: 'POST',
      path: '/v1/users',
      headers: { 'x-client-ip': from.clientIp },
      body: registrationOf(form, page.value, slug, from.channel),
      timeoutMs: this.options.timeoutMs,
    });
    return res.status === 202 ? SIGNUP_SENT : formRefusal(res);
  }

  /** A signed-in, verified account asks to join the firm of the page (identity `POST /v1/firm-self-joins`). */
  async join(token: string, slug: string, newsConsent?: boolean): Promise<UpstreamResponse> {
    const page = await this.page(slug);
    if (!page.ok) return page.response;
    if (!page.value.signUpOpen) return notFound;
    return this.upstream.call('identity', token, {
      method: 'POST',
      path: '/v1/firm-self-joins',
      headers: {},
      body: {
        firmId: page.value.firmId,
        pageVersion: page.value.pageVersion,
        slug,
        ...(newsConsent === undefined ? {} : { newsConsent }),
      },
      timeoutMs: this.options.timeoutMs,
    });
  }
}
