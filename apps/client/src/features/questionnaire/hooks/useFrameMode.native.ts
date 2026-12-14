import type { FrameMode } from '../model/frameLayout';

/** Phones keep the phone layout; the frame (stage list, side panel, drawer) is built for the web. */
export function useFrameMode(): FrameMode {
  return 'phone';
}
