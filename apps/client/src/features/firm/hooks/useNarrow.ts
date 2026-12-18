import { useWindowDimensions } from 'react-native';
import { breakpoints } from '../../../theme/tokens';

/** The window is phone-sized (under the tablet breakpoint): the firm area shows one case at a time (ADR 0001). */
export function useNarrow(): boolean {
  const { width } = useWindowDimensions();
  return width < breakpoints.tablet;
}
