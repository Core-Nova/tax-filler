/** Shapes and helpers of `GET /api/v1/home` (contracts/openapi/bff.yaml, tag finish). */
import type { HomeView } from '@taxfiller/api-types';
import { hrefFor } from '../../finish';
import type { CaseInfo } from '../../../interview/types';
import { size } from '../../../theme/tokens';

export type HomeData = HomeView;
export type StageId = HomeData['stages'][number]['id'];
export type StageState = HomeData['stages'][number]['state'];
/** Where "Continue" goes; `key` (question, document or detail) absent means where the person left off. */
type HomeNext = HomeData['next'];

/** The route "Continue" opens. The server picked the place; the client only maps it to an address. */
export function hrefForNext(next: HomeNext): string {
  switch (next.screen) {
    case 'review':
      return '/review';
    case 'prepared':
      return '/prepared';
    case 'interview':
      return next.key ? hrefFor({ screen: 'interview', key: next.key }) : '/interview';
    default:
      return next.key ? hrefFor({ screen: next.screen, key: next.key }) : `/${next.screen}`;
  }
}

/** True once the person has done anything: then the main button reads "Continue", else "Start". */
export function hasStarted(home: HomeData | null): boolean {
  if (!home?.case) return false;
  return home.stages.some((s) => s.state !== 'not_started');
}

/** The return Home is about: the one the person picked or started here (CY18), else the server's (latest year). */
export function focusCase(
  pickedId: string | undefined,
  cases: CaseInfo[],
  home: HomeData | null,
): CaseInfo | null {
  const picked = pickedId ? cases.find((c) => c.id === pickedId) : undefined;
  return picked ?? home?.case ?? null;
}

/** True when the focused return is the one the server's stages and `next` describe. */
export function focusIsHomeCase(focus: CaseInfo | null, home: HomeData | null): boolean {
  return !focus || focus.id === home?.case?.id;
}

/** What the main button does: where it goes, which return it works on, and its words. */
export interface MainAction {
  href: string;
  /** The return to work on; null without any (the interview then opens the default one). */
  caseId: string | null;
  /** The return's tax year, named in the label; null without a return. */
  year: number | null;
  started: boolean;
}

/**
 * The main button continues the focused return. For the server's own return it goes where the server says; for
 * another one (picked or just started here) it opens that return's interview where the person left off, so the
 * questions are about that return's year.
 */
export function mainAction(focus: CaseInfo | null, home: HomeData | null): MainAction {
  if (!focusIsHomeCase(focus, home) && focus) {
    return { href: '/interview', caseId: focus.id, year: focus.taxYear, started: true };
  }
  const own = home?.case ?? null;
  return {
    href: home ? hrefForNext(home.next) : '/interview',
    caseId: own?.id ?? null,
    year: own?.taxYear ?? null,
    started: hasStarted(home),
  };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The address to show under "You are signed in as": the e-mail when the session carries one, never an account id. */
export function signedInLabel(me: { email?: unknown }): string | null {
  const email = typeof me.email === 'string' ? me.email.trim() : '';
  if (!email || UUID.test(email) || !email.includes('@')) return null;
  return email;
}

/** One column with the actions pinned at the foot on a phone; from the tablet column on, cards side by side. */
export type HomeLayout = 'phone' | 'wide';

export function homeLayoutFor(contentWidth: number): HomeLayout {
  return contentWidth >= size.tabletColumn ? 'wide' : 'phone';
}
