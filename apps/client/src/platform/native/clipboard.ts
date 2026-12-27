// eslint-disable-next-line sonarjs/deprecation -- see below: the core still ships it, a new module would need a new build of the app
import { Clipboard as RNClipboard } from 'react-native';
import type { Clipboard } from '../types';

/** The part of React Native's clipboard used here. */
interface TextBoard {
  setString(text: string): void;
}

// eslint-disable-next-line sonarjs/deprecation, @typescript-eslint/no-deprecated -- the only place that names it
const CORE: TextBoard = RNClipboard;

/**
 * React Native's own clipboard: the core still ships it (with a notice that it will move out one day), so copying needs no new
 * native module and no new build of the app. When the core drops it, `expo-clipboard` takes its place here.
 */
export function createNativeClipboard(board: TextBoard = CORE): Clipboard {
  return {
    available: true,
    copy: (text) => {
      try {
        board.setString(text);
        return Promise.resolve(true);
      } catch {
        return Promise.resolve(false);
      }
    },
  };
}
