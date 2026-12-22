import { describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config.js';
import { HttpOidcClient, signInLanguage } from '../src/oidc.js';

describe('the sign-in language (OIDC ui_locales)', () => {
  it('keeps bg and en, from a tag or a list, and drops anything else', () => {
    expect(signInLanguage('bg')).toBe('bg');
    expect(signInLanguage('EN')).toBe('en');
    expect(signInLanguage('en-GB')).toBe('en');
    expect(signInLanguage('bg en')).toBe('bg');
    expect(signInLanguage('de')).toBeUndefined();
    expect(signInLanguage('')).toBeUndefined();
    expect(signInLanguage(['bg'])).toBeUndefined();
    expect(signInLanguage(undefined)).toBeUndefined();
  });

  it('the authorize request carries ui_locales only when the app gave its language', () => {
    const oidc = new HttpOidcClient(loadConfig({ LOG_LEVEL: 'silent' }));
    const withLanguage = new URL(oidc.authorizeUrl('s1', 'c1', 'bg'));
    expect(withLanguage.pathname).toBe('/oauth2/authorize');
    expect(withLanguage.searchParams.get('ui_locales')).toBe('bg');
    expect(withLanguage.searchParams.get('code_challenge')).toBe('c1');
    expect(new URL(oidc.authorizeUrl('s1', 'c1')).searchParams.has('ui_locales')).toBe(false);
  });
});
