import { createContext, useCallback, useContext, useEffect, useMemo, useRef } from 'react';
import type { ReactNode } from 'react';
import type { LiveEvents } from '../../../platform';
import { type LiveEvent, POLL_MS, RESYNC } from '../model/live';
import { LiveConnection, type Schedule } from './liveConnection';

type Listener = (event: LiveEvent) => void;

interface LiveContextValue {
  /** True where the screens poll: signed in, but no stream can be opened (phone). */
  polling: boolean;
  subscribe(listener: Listener): () => void;
}

/** The browser refuses its own `setTimeout` when it is called as a method of another object, so it is wrapped. */
const later: Schedule = (run, ms) => setTimeout(run, ms);

const LiveContext = createContext<LiveContextValue | null>(null);

/**
 * Reads `GET /api/firm/v1/events` while `active` (signed in) and hands each `{type, id}` to the screens that listen.
 * When the browser gave up on the stream it is opened again after a pause (1 s, doubling, at most 30 s) and every
 * listener gets a resync, since events in between may be lost. Closing on sign-out or unmount ends the stream.
 */
export function FirmLiveProvider({
  source,
  url,
  active,
  children,
  schedule = later,
}: {
  source: LiveEvents;
  url: string;
  active: boolean;
  children: ReactNode;
  /** Tests pass a fake timer. */
  schedule?: Schedule;
}) {
  const listeners = useRef(new Set<Listener>());
  const streaming = source.available && active;

  useEffect(() => {
    if (!streaming) return undefined;
    const connection = new LiveConnection(source, url, emitter(listeners.current), schedule);
    connection.open();
    return () => connection.close();
  }, [streaming, source, url, schedule]);

  const subscribe = useCallback((listener: Listener) => {
    listeners.current.add(listener);
    return () => {
      listeners.current.delete(listener);
    };
  }, []);
  const polling = active && !source.available;
  const value = useMemo(() => ({ polling, subscribe }), [polling, subscribe]);
  return <LiveContext.Provider value={value}>{children}</LiveContext.Provider>;
}

/** Hands an event to every listener that is subscribed when it arrives. */
const emitter = (listeners: Set<Listener>) => (event: LiveEvent) =>
  listeners.forEach((listener) => listener(event));

const REFRESH_DELAY_MS = 300;

/**
 * Runs `refresh` when an event of one of `types` arrives (a burst is one refresh), and every 30 seconds where no
 * stream is open (phone). `accept` narrows to one record. Without a provider (tests, signed out) it does nothing.
 */
export function useLiveRefresh(
  refresh: () => void,
  types: readonly string[],
  accept: (event: LiveEvent) => boolean = () => true,
): void {
  const live = useContext(LiveContext);
  const latest = useRef({ refresh, accept, types });
  latest.current = { refresh, accept, types };
  const typesKey = types.join(',');

  useEffect(() => {
    if (!live) return undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const unsubscribe = live.subscribe((event) => {
      const current = latest.current;
      const relevant =
        event.type === RESYNC.type ||
        (current.types.some((t) => event.type === `${t}.changed`) && current.accept(event));
      if (!relevant || timer) return;
      timer = setTimeout(() => {
        timer = undefined;
        latest.current.refresh();
      }, REFRESH_DELAY_MS);
    });
    return () => {
      unsubscribe();
      if (timer) clearTimeout(timer);
    };
  }, [live, typesKey]);

  const polling = live?.polling ?? false;
  useEffect(() => {
    if (!polling) return undefined;
    const interval = setInterval(() => latest.current.refresh(), POLL_MS);
    return () => clearInterval(interval);
  }, [polling]);
}
