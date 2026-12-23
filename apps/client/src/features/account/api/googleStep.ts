import type { AppReturn } from '@taxfiller/api-types';
import { createAuthBrowser } from '../../../platform/authBrowser';
import type { AuthBrowser } from '../../../platform';
import { NATIVE_REDIRECT_URI } from '../../auth/nativeSignIn';
import { goTo } from './navigate';

/** How a Google step on identity's pages ended, as far as this screen can tell. */
export type GoogleStepOutcome =
  /** The web: the window went to identity; identity brings it back to `/account/security?<param>=...`. */
  | { kind: 'left' }
  /** The phone: the person closed the system browser before identity answered. */
  | { kind: 'closed' }
  /** The phone: identity's value of the step's query name (`deletion`, `google`), state checked. */
  | { kind: 'back'; value: string | undefined }
  /** The phone: an answer whose state is not the one this step sent; nothing in it is believed. */
  | { kind: 'foreign' };

/**
 * A Google step (deletion re-authentication, link) on identity's pages. The web navigates its own window there. A phone asks
 * identity to send its system browser back to the app's redirect URI with a fresh state, opens the page in that browser
 * (never a web view), and accepts the answer only when the state matches.
 */
export interface GoogleStep {
  /** The way back to name in the start call: the app's redirect URI and a new state on a phone, nothing on the web. */
  target(): AppReturn | undefined;
  /** Opens identity's page [url]; [param] is the query name identity answers with. */
  open(url: string, target: AppReturn | undefined, param: string): Promise<GoogleStepOutcome>;
}

/** The query of an address as name/value pairs; React Native's URL has no reliable `searchParams`, so parsed by hand. */
function queryOf(url: string): Map<string, string> {
  const query = url.split('#')[0]?.split('?')[1] ?? '';
  const pairs = new Map<string, string>();
  for (const part of query.split('&')) {
    const [name, value = ''] = part.split('=');
    if (!name) continue;
    try {
      pairs.set(decodeURIComponent(name), decodeURIComponent(value.replace(/\+/g, ' ')));
    } catch {
      // a malformed escape: the pair is dropped, the state check then refuses the answer
    }
  }
  return pairs;
}

/** The outcome of the address the system browser came back with (null: closed). */
function outcomeOf(returned: string | null, target: AppReturn, param: string): GoogleStepOutcome {
  if (returned === null) return { kind: 'closed' };
  if (!returned.startsWith(target.returnTo)) return { kind: 'foreign' };
  const query = queryOf(returned);
  if (query.get('state') !== target.state) return { kind: 'foreign' };
  return { kind: 'back', value: query.get(param) };
}

export function createGoogleStep(browser: AuthBrowser = createAuthBrowser()): GoogleStep {
  return {
    target: () =>
      browser.available ? { returnTo: NATIVE_REDIRECT_URI, state: browser.newState() } : undefined,
    async open(url, target, param) {
      if (!browser.available || !target) {
        goTo(url); // the page is left
        return { kind: 'left' };
      }
      return outcomeOf(await browser.open(url, target.returnTo), target, param);
    },
  };
}
