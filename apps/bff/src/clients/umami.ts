import type { DeviceClass, PageView, PageViewSender } from '../models/pageView.js';

/**
 * OP03: sends one page view to the self-hosted Umami's collect endpoint, from the server. Everything about Umami's API
 * that could not be checked offline is in this class and marked [verify]:
 *
 * - `POST /api/send` with `{type: "event", payload: {website, hostname, url, screen}}` records a page view (Umami 2.x;
 *   `language`, `referrer` and `title` are optional and left out on purpose) [verify against 2.19].
 * - Umami takes browser, OS and device from the User-Agent and the screen size and drops requests whose User-Agent
 *   looks like a bot; one fixed browser-like value per device class is sent, never the visitor's own header [verify:
 *   neither value is classed as a bot, and Umami derives `mobile` / `desktop` from them].
 * - Umami reads the visitor's address from the connection or from proxy headers; none is set here, so it sees only
 *   the BFF pod. A 2xx answer means recorded; its body (a cache token) is ignored.
 *
 * Plain `fetch`, not the downstream caller: no trace header, request id or token goes to Umami.
 */
export interface UmamiTarget {
  /** Umami's base URL, for example `http://umami.umami.svc`. */
  url: string;
  /** The website id from Umami's settings (a UUID). */
  websiteId: string;
  /** The app's host name, as Umami's website is registered (not personal: the same for everyone). */
  hostname: string;
  timeoutMs: number;
}

/** Fixed User-Agent per device class: tells Umami phone or desktop and nothing else [verify]. */
export const DEVICE_AGENTS: Readonly<Record<DeviceClass, string>> = {
  phone:
    'Mozilla/5.0 (Linux; Android 14; Mobile) AppleWebKit/537.36 (KHTML, like Gecko) Mobile Safari/537.36',
  desktop: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Safari/537.36',
};

/** Fixed screen size per device class: Umami's device type comes from it [verify]. */
export const DEVICE_SCREENS: Readonly<Record<DeviceClass, string>> = {
  phone: '390x844',
  desktop: '1920x1080',
};

/** The collect endpoint of a base URL. */
export function collectUrl(base: string): string {
  return new URL('/api/send', base).toString();
}

export class UmamiPageViewSender implements PageViewSender {
  private readonly fetchImpl: typeof fetch;

  constructor(
    private readonly target: UmamiTarget,
    fetchImpl?: typeof fetch,
  ) {
    this.fetchImpl = fetchImpl ?? fetch;
  }

  /** The request body for one view: website, host name, template and screen size only. */
  body(view: PageView): unknown {
    return {
      type: 'event',
      payload: {
        website: this.target.websiteId,
        hostname: this.target.hostname,
        url: view.route,
        screen: DEVICE_SCREENS[view.device],
      },
    };
  }

  async send(view: PageView): Promise<boolean> {
    try {
      const res = await this.fetchImpl(collectUrl(this.target.url), {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'user-agent': DEVICE_AGENTS[view.device],
        },
        body: JSON.stringify(this.body(view)),
        signal: AbortSignal.timeout(this.target.timeoutMs),
        redirect: 'error',
      });
      await res.body?.cancel().catch(() => undefined);
      return res.ok;
    } catch {
      return false;
    }
  }
}
