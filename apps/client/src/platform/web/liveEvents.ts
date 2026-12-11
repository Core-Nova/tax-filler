import type { LiveEvents } from '../types';

function parse(data: string): { type: string; id: string } | null {
  try {
    const value = JSON.parse(data) as { type?: unknown; id?: unknown };
    return typeof value.type === 'string' && typeof value.id === 'string'
      ? { type: value.type, id: value.id }
      : null;
  } catch {
    return null;
  }
}

/** The browser's `EventSource` with the session cookie; it reconnects by itself and sends `Last-Event-ID`. */
export function createWebLiveEvents(): LiveEvents {
  const available = typeof EventSource !== 'undefined';
  return {
    available,
    open(url, handlers) {
      if (!available) return () => undefined;
      const source = new EventSource(url, { withCredentials: true });
      source.onopen = () => handlers.onOpen();
      source.onmessage = (message: MessageEvent<string>) => {
        const event = parse(message.data);
        if (event) handlers.onEvent(event);
      };
      // while the browser is still retrying (`CONNECTING`) nothing is lost; once it gave up (`CLOSED`) the caller reopens
      source.onerror = () => {
        if (source.readyState === EventSource.CLOSED) handlers.onClosed();
      };
      return () => source.close();
    },
  };
}
