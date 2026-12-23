import { describe, expect, it } from 'vitest';
import { createAuthBrowser } from '../../src/platform/authBrowser';
import { nativeStubs } from '../stubs/native/modules';

/** Identity's account steps on a phone (deletion re-authentication, Google link): the system browser, never a web view. */
describe('auth browser on a phone', () => {
  it('resolves to the native adapter', () => {
    expect(createAuthBrowser().available).toBe(true);
  });

  it('makes a 32-character URL-safe state from 24 platform random bytes', () => {
    const state = createAuthBrowser().newState();
    expect(state).toMatch(/^[A-Za-z0-9_-]{32}$/);
    expect(nativeStubs().crypto.getRandomBytes).toHaveBeenCalledWith(24);
  });

  it('opens the page in the auth session (shared cookies) and answers the address it came back to', async () => {
    const { webBrowser } = nativeStubs();
    webBrowser.session.result = {
      type: 'success',
      url: 'taxfiller://auth/callback?deletion=reauthenticated&state=s',
    };
    const back = await createAuthBrowser().open(
      'https://identity.test/login/google/confirm?ticket=t',
      'taxfiller://auth/callback',
    );
    expect(back).toBe('taxfiller://auth/callback?deletion=reauthenticated&state=s');
    expect(webBrowser.openAuthSessionAsync).toHaveBeenCalledWith(
      'https://identity.test/login/google/confirm?ticket=t',
      'taxfiller://auth/callback',
      { preferEphemeralSession: false },
    );
  });

  it.each(['cancel', 'dismiss', 'locked'])('a %s answer is a closed browser', async (type) => {
    nativeStubs().webBrowser.session.result = { type };
    expect(
      await createAuthBrowser().open('https://identity.test/x', 'taxfiller://auth/callback'),
    ).toBeNull();
  });
});
