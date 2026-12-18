import { createContext, useContext, useMemo } from 'react';
import type { Api } from '../../../api/client';
import { useAuth } from '../../../providers';
import type {
  Booking,
  BookingRules,
  BookingSetup,
  BookingSlots,
  WorkInterval,
} from '../model/booking';

/**
 * AF17: the client booking link behind the BFF (`/api/portal/v1/booking/...` for the contact, `/api/firm/v1/booking/...`
 * for the firm). Both flags off answer 404; the screens then say nothing is offered. Tests pass a fake through
 * [BookingApiContext].
 */
export interface BookingApi {
  /** The free slots of the client's team; [client] is left out when the contact has one client group. */
  slots(client: string | undefined, from?: string, to?: string): Promise<BookingSlots>;
  mine(client: string | undefined): Promise<{ items: Booking[] }>;
  book(
    client: string | undefined,
    slot: { memberId: string; start: string },
    topic?: string,
  ): Promise<Booking>;
  reschedule(id: string, slot: { memberId: string; start: string }): Promise<Booking>;
  cancel(id: string): Promise<Booking>;
  /** The firm: rules and hours. */
  setup(): Promise<BookingSetup>;
  saveRules(rules: BookingRules): Promise<void>;
  saveHours(memberId: string, intervals: WorkInterval[]): Promise<void>;
}

const PORTAL = '/api/portal/v1/booking';
const FIRM = '/api/firm/v1/booking';

export class HttpBookingApi implements BookingApi {
  constructor(private readonly api: Api) {}

  private query(values: Record<string, string | undefined>): string {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(values)) if (value) params.set(key, value);
    const text = params.toString();
    return text ? `?${text}` : '';
  }

  slots(client: string | undefined, from?: string, to?: string) {
    return this.api.request<BookingSlots>(
      'GET',
      `${PORTAL}/slots${this.query({ client, from, to })}`,
      undefined,
      { retries: 0 },
    );
  }

  mine(client: string | undefined) {
    return this.api.request<{ items: Booking[] }>(
      'GET',
      `${PORTAL}/meetings${this.query({ client })}`,
      undefined,
      { retries: 0 },
    );
  }

  book(client: string | undefined, slot: { memberId: string; start: string }, topic?: string) {
    return this.api.request<Booking>(
      'POST',
      `${PORTAL}/meetings`,
      {
        ...slot,
        ...(client ? { client } : {}),
        ...(topic ? { topic } : {}),
      },
      { retries: 0 },
    );
  }

  reschedule(id: string, slot: { memberId: string; start: string }) {
    return this.api.request<Booking>(
      'POST',
      `${PORTAL}/meetings/${encodeURIComponent(id)}/reschedule`,
      slot,
      { retries: 0 },
    );
  }

  cancel(id: string) {
    return this.api.request<Booking>(
      'POST',
      `${PORTAL}/meetings/${encodeURIComponent(id)}/cancel`,
      {},
      { retries: 0 },
    );
  }

  setup() {
    return this.api.request<BookingSetup>('GET', `${FIRM}/settings`, undefined, { retries: 0 });
  }

  async saveRules(rules: BookingRules) {
    await this.api.request<unknown>('PUT', `${FIRM}/settings`, rules);
  }

  async saveHours(memberId: string, intervals: WorkInterval[]) {
    await this.api.request<unknown>('PUT', `${FIRM}/hours/${encodeURIComponent(memberId)}`, {
      intervals,
    });
  }
}

export const BookingApiContext = createContext<BookingApi | null>(null);

export function useBookingApi(): BookingApi {
  const given = useContext(BookingApiContext);
  const auth = useAuth();
  return useMemo(() => given ?? new HttpBookingApi(auth.api), [given, auth.api]);
}
