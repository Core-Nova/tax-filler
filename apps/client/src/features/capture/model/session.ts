/**
 * The state of one scan on the camera screen: the pages, which one is selected and which one is
 * being retaken. A reducer, so every rule (a retake keeps the place, a deleted page leaves the
 * selection, the page limit) is tested without a screen. Pure.
 */
import {
  type ScanPage,
  addPage,
  canAddPage,
  nextPageId,
  removePage,
  replacePage,
  shiftPage,
} from './pages';

export interface SessionState {
  pages: ScanPage[];
  selectedId: string | null;
  /** The page the next picture replaces. */
  retakeId: string | null;
}

export type Shot = Omit<ScanPage, 'id'>;

export type SessionAction =
  | { type: 'shot'; shot: Shot }
  | { type: 'import'; shots: Shot[] }
  | { type: 'select'; id: string | null }
  | { type: 'remove'; id: string }
  | { type: 'shift'; id: string; step: -1 | 1 }
  | { type: 'retake'; id: string }
  | { type: 'cancelRetake' };

export const EMPTY_SESSION: SessionState = { pages: [], selectedId: null, retakeId: null };

function append(state: SessionState, shot: Shot): SessionState {
  if (!canAddPage(state.pages)) return state;
  const page: ScanPage = { ...shot, id: nextPageId(state.pages) };
  return { ...state, pages: addPage(state.pages, page), selectedId: page.id };
}

export function sessionReducer(state: SessionState, action: SessionAction): SessionState {
  switch (action.type) {
    case 'shot':
      return state.retakeId
        ? {
            pages: replacePage(state.pages, state.retakeId, action.shot),
            selectedId: state.retakeId,
            retakeId: null,
          }
        : append(state, action.shot);
    case 'import':
      return action.shots.reduce(append, { ...state, retakeId: null });
    case 'select':
      return { ...state, selectedId: action.id };
    case 'remove':
      return {
        pages: removePage(state.pages, action.id),
        selectedId: state.selectedId === action.id ? null : state.selectedId,
        retakeId: state.retakeId === action.id ? null : state.retakeId,
      };
    case 'shift':
      return { ...state, pages: shiftPage(state.pages, action.id, action.step) };
    case 'retake':
      return state.pages.some((p) => p.id === action.id)
        ? { ...state, retakeId: action.id, selectedId: action.id }
        : state;
    case 'cancelRetake':
      return { ...state, retakeId: null };
  }
}
