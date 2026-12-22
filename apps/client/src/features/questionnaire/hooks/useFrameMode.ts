import { useContentWidth } from '../../../components/contentWidth';
import { type FrameMode, frameModeFor } from '../model/frameLayout';

/** The layout of the questionnaire for the room it has (web; the window less a frame's sidebar); it follows a resize. */
export function useFrameMode(): FrameMode {
  return frameModeFor(useContentWidth());
}
