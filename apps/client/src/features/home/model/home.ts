/** Shapes and helpers of `GET /api/v1/home` (contracts/openapi/bff.yaml, tag finish). */
import type { HomeView } from '@taxfiller/api-types';
import { hrefFor } from '../../finish/model/targets';

export type HomeData = HomeView;
export type StageId = HomeData['stages'][number]['id'];
export type StageState = HomeData['stages'][number]['state'];
/** Where "Continue" goes; `key` (question, document or detail) absent means where the person left off. */
export type HomeNext = HomeData['next'];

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
