/** Shapes and helpers of `GET /api/v1/home` (contracts/openapi/bff.yaml, tag finish). */
import type { CaseInfo } from '../../../interview/types';
import { hrefFor } from '../../finish/model/targets';

export type StageId = 'questions' | 'documents' | 'details' | 'review' | 'prepared';
export type StageState = 'not_started' | 'in_progress' | 'done';

export interface HomeNext {
  screen: 'interview' | 'documents' | 'details' | 'review' | 'prepared';
  /** The question, document or detail to open; absent means where the person left off. */
  key?: string;
}

export interface HomeData {
  case: CaseInfo | null;
  stages: { id: StageId; state: StageState }[];
  progress: { answered: number; total: number } | null;
  missingCount: number;
  next: HomeNext;
}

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
