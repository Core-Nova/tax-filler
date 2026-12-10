import type { Camera } from '../types';
import { chooseWithInput } from './files';

/**
 * The browser has no capture-one-photo API without a live video element, so this uses the
 * file input's `capture` hint: phones open the camera, desktops open the file chooser.
 * Permission is asked by the browser itself at that moment.
 */
export function createWebCamera(): Camera {
  const available = typeof document !== 'undefined';
  return {
    available,
    requestPermission: () => Promise.resolve(available ? 'granted' : 'unavailable'),
    capturePhoto: () => chooseWithInput(['image/*'], true),
  };
}
