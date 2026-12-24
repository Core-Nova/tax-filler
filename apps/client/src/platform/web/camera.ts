import type { Camera } from '../types';
import { chooseWithInput } from './files';

/** What a photo from the phone's camera app may come back as; both are upload types. */
export const CAMERA_PHOTO_TYPES = ['image/jpeg', 'image/png'] as const;

/** The parts of `navigator` and `matchMedia` the phone check reads (injectable for tests). */
export interface BrowserTraits {
  userAgent: string;
  maxTouchPoints: number;
  coarsePointer: boolean;
}

function currentTraits(): BrowserTraits | undefined {
  if (typeof navigator === 'undefined' || typeof document === 'undefined') return undefined;
  const coarse =
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(pointer: coarse)').matches
      : false;
  return {
    userAgent: navigator.userAgent,
    maxTouchPoints: navigator.maxTouchPoints || 0,
    coarsePointer: coarse,
  };
}

/**
 * A phone or tablet browser, where the file input's `capture` hint opens the camera app. iPadOS
 * Safari says "Macintosh", so a touch screen with a coarse pointer counts too; a laptop with a
 * touch screen keeps a fine pointer (its touchpad) and stays out.
 */
export function isPhoneBrowser(traits: BrowserTraits | undefined = currentTraits()): boolean {
  if (!traits) return false;
  if (/Android|iPhone|iPad|iPod|Mobile/i.test(traits.userAgent)) return true;
  return traits.maxTouchPoints > 1 && traits.coarsePointer;
}

/**
 * The browser has no capture-one-photo API without a live video element, so this uses the file
 * input's `capture` hint, which opens the phone's camera app; the photo comes back as a file.
 * Desktops have no camera app to open (the hint would only show the file chooser again), so the
 * camera counts as unavailable there and screens show only "Choose a file". Permission is asked by
 * the phone itself when the camera app opens.
 */
export function createWebCamera(phone: () => boolean = () => isPhoneBrowser()): Camera {
  const available = typeof document !== 'undefined' && phone();
  return {
    available,
    requestPermission: () => Promise.resolve(available ? 'granted' : 'unavailable'),
    capturePhoto: () =>
      available ? chooseWithInput(CAMERA_PHOTO_TYPES, true) : Promise.resolve(null),
  };
}
