import { Platform } from 'react-native';

/**
 * react-native-web marks a modal `aria-modal` at once but gives it `role="dialog"` only when the slide or fade has
 * ended, so an animated modal is a role-less `aria-modal` element on the way in and out (axe `aria-allowed-attr`,
 * MB19). On the web a modal appears without animation; the phone apps keep the given one.
 */
export function modalAnimation<T extends 'slide' | 'fade'>(native: T): T | 'none' {
  return Platform.OS === 'web' ? 'none' : native;
}
