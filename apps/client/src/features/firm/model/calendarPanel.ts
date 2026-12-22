/** What the calendar's side panel shows: a new meeting on a day, an open meeting, or nothing. */
export type Panel =
  /** `clientId`: the client group the new meeting is with (the onboarding board books for one). */
  { kind: 'new'; day: string; clientId?: string } | { kind: 'meeting'; id: string } | null;
