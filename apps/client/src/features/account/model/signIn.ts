import type { SignInMethods } from '@taxfiller/api-types';

/** What the section shows about the ways in; built from identity's list. */
export interface SignInView {
  hasPassword: boolean;
  /** When Google was linked, or undefined when it is not. */
  googleLinkedAt: string | undefined;
  googleAvailable: boolean;
}

export function signInView(list: SignInMethods): SignInView {
  const google = list.methods.find((m) => m.method === 'google');
  return {
    hasPassword: list.methods.some((m) => m.method === 'password'),
    googleLinkedAt: google ? (google.linkedAt ?? '') : undefined,
    googleAvailable: list.googleAvailable,
  };
}

/** Linked accounts always show the section (they can still unlink); others only while Google can be linked. */
export const sectionVisible = (view: SignInView): boolean =>
  view.googleAvailable || view.googleLinkedAt !== undefined;

/** The reasons identity puts in `?google=` when it sends the browser back (`GoogleLoginHandlers`, `ExternalIdentities`). */
export const GOOGLE_RETURN_REASONS = [
  'google_in_use',
  'google_unverified',
  'google_not_allowed',
  'google_already_linked',
  'google_cancelled',
  'google_unavailable',
  'google_failed',
] as const;

export type GoogleNotice = 'linked' | (typeof GOOGLE_RETURN_REASONS)[number];

/** The notice for the `google` query value; anything unknown (or a list from a hand-made address) shows nothing. */
export function noticeOf(param: string | string[] | undefined): GoogleNotice | undefined {
  const value = Array.isArray(param) ? param[0] : param;
  if (value === 'linked') return 'linked';
  return (GOOGLE_RETURN_REASONS as readonly string[]).includes(value ?? '')
    ? (value as GoogleNotice)
    : undefined;
}
