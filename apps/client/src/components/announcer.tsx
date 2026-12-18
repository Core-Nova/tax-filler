import { type ReactNode, createContext, useCallback, useContext, useEffect, useState } from 'react';
import { Text as RNText, View } from 'react-native';

/** Says a short confirmation ("Saved", "Sent", "Deleted") to a screen reader without moving focus. */
export type Announce = (message: string) => void;

/** A no-break space: invisible, but it makes the text differ, so a repeated message is spoken again. */
const NBSP = String.fromCharCode(160);

const noop: Announce = () => undefined;
const AnnounceContext = createContext<Announce>(noop);

/** The one way to speak a confirmation: the shared polite live region of the app (AF47). A no-op without a provider. */
export const useAnnounce = (): Announce => useContext(AnnounceContext);

/** Visually hidden, still read: one pixel, clipped, never `display: none` (that would silence it). */
const hidden = {
  position: 'absolute',
  width: 1, // a11y-ok: a visually hidden live region, the text is read, not drawn
  height: 1, // a11y-ok: a visually hidden live region
  margin: -1,
  overflow: 'hidden',
} as const;

/**
 * Mounted once, by `Providers`: renders the polite live region (always in the page, so a change is announced) and gives
 * `useAnnounce` to every screen. The same message twice in a row is still spoken (a trailing no-break space flips the text).
 */
export function AnnouncerProvider({ children }: { children: ReactNode }) {
  const [text, setText] = useState('');
  const announce = useCallback<Announce>((message) => {
    setText((previous) => (previous === message ? `${message}${NBSP}` : message));
  }, []);
  return (
    <AnnounceContext.Provider value={announce}>
      {children}
      <View
        testID="announcer"
        role="status"
        aria-live="polite"
        aria-atomic
        accessibilityLiveRegion="polite"
        style={hidden}
      >
        <RNText>{text}</RNText>
      </View>
    </AnnounceContext.Provider>
  );
}

/** Renders nothing; speaks `message` when it appears or changes. Put it next to the confirmation text it repeats. */
export function Announcement({ message }: { message: string | null | undefined }) {
  const announce = useAnnounce();
  useEffect(() => {
    if (message) announce(message);
  }, [message, announce]);
  return null;
}
