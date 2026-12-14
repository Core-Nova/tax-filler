import { useWindowDimensions } from 'react-native';
import { type FrameMode, frameModeFor } from '../model/frameLayout';

/** The layout of the questionnaire for the window width (web); it follows a resize. */
export function useFrameMode(): FrameMode {
  return frameModeFor(useWindowDimensions().width);
}
