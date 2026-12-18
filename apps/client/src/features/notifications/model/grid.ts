import type { AccountNotificationPreferences, Workspace } from '@taxfiller/api-types';

export type Audience = 'account' | 'member' | 'contact';

/** The channels shown, in this order; a key shows only the channels it allows (SMS and Viber appear when the service lists them). */
export const CHANNELS = ['in_app', 'push', 'email', 'sms', 'viber'] as const;
export type GridChannel = (typeof CHANNELS)[number];

export interface GridCell {
  enabled: boolean;
}

export interface GridRow {
  eventKey: string;
  label: string;
  locked: boolean;
  /** Per channel: undefined when the key does not use the channel. */
  cells: Partial<Record<GridChannel, GridCell>>;
}

/** Pending switches by `eventKey|channel`. */
export type Edits = Record<string, boolean>;

export const editKey = (eventKey: string, channel: string) => `${eventKey}|${channel}`;

/**
 * The audiences whose notices this person can get: always their own account, a firm's when they are a member of one, a
 * client portal's when they are a contact of one. An unknown list (not read yet) is the account's alone.
 */
export function audiencesOf(workspaces: readonly Pick<Workspace, 'kind'>[]): Audience[] {
  const out: Audience[] = ['account'];
  if (workspaces.some((w) => w.kind === 'firm')) out.push('member');
  if (workspaces.some((w) => w.kind === 'portal')) out.push('contact');
  return out;
}

/** The grid of the keys of [audiences] with the person's pending switches applied; other audiences' keys are left out. */
export function gridRows(
  prefs: AccountNotificationPreferences,
  audiences: readonly Audience[],
  edits: Edits,
): GridRow[] {
  return prefs.notifications
    .filter((n) => audiences.includes(n.audience))
    .map((n) => {
      const cells: GridRow['cells'] = {};
      for (const channel of CHANNELS) {
        const state = n.channels.find((c) => c.channel === channel);
        if (state)
          cells[channel] = { enabled: edits[editKey(n.eventKey, channel)] ?? state.enabled };
      }
      return { eventKey: n.eventKey, label: n.label, locked: n.locked, cells };
    });
}

/** Only the switches that differ from what is saved, so the service changes nothing else. */
export function changesOf(
  prefs: AccountNotificationPreferences,
  edits: Edits,
): { eventKey: string; channel: string; enabled: boolean }[] {
  const out: { eventKey: string; channel: string; enabled: boolean }[] = [];
  for (const [key, enabled] of Object.entries(edits)) {
    const [eventKey = '', channel = ''] = key.split('|');
    const saved = prefs.notifications
      .find((n) => n.eventKey === eventKey)
      ?.channels.find((c) => c.channel === channel);
    if (saved && saved.enabled !== enabled) out.push({ eventKey, channel, enabled });
  }
  return out;
}
