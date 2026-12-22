import { type ReactNode, createContext, useContext } from 'react';
import { useWindowDimensions } from 'react-native';

/**
 * The width a workspace frame takes from the window (its sidebar), so the screens inside it lay out for the room they
 * really have and not for the whole window. Zero outside a frame.
 */
const FrameInsetContext = createContext(0);

/** Wraps the main column of a frame that draws a sidebar `inset` pixels wide beside it. */
export function FrameInset({ inset, children }: Readonly<{ inset: number; children: ReactNode }>) {
  return <FrameInsetContext.Provider value={inset}>{children}</FrameInsetContext.Provider>;
}

/** The window width less what a surrounding frame takes; never below zero. */
export function contentWidthOf(windowWidth: number, inset: number): number {
  return Math.max(0, windowWidth - inset);
}

/** The width a screen lays itself out for: the window, less a frame's sidebar when it sits in one. */
export function useContentWidth(): number {
  const { width } = useWindowDimensions();
  return contentWidthOf(width, useContext(FrameInsetContext));
}

/** True inside a workspace frame: the frame then carries the navigation and sign-out, the screen need not. */
export function useInFrame(): boolean {
  return useContext(FrameInsetContext) > 0;
}
