import type { components } from '@taxfiller/api-types';

type Schemas = components['schemas'];

/** Shapes of the accountant workspace routes (bff.yaml tag `workspaces`, AC10). */
export type AccountantWorkspace = Schemas['AccountantWorkspace'];
export type WorkspaceSlots = Schemas['WorkspaceSlots'];
export type ManagedClient = Schemas['ManagedClient'];

/** What the add-client form sends: the label for the list and, optionally, the contact address. */
export interface NewManagedClient {
  displayName: string;
  email?: string;
}

/** Managed clients live in an own (solo) workspace; a `viewer` there reads but does not change them. */
export const canManageClients = (workspace: AccountantWorkspace | undefined): boolean =>
  workspace?.kind === 'solo' && !workspace.roles.includes('viewer');

/** A rough address check before sending (the BFF and identity check it for real). */
export const looksLikeEmail = (value: string): boolean =>
  /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());

/** Only accountant accounts see the area; a missing tier counts as personal. */
export const isAccountantTier = (tier: string | undefined): boolean => tier === 'accountant';

/** Own workspace first, then the firms; the order the BFF gave is kept inside each group. */
export function orderedWorkspaces(items: readonly AccountantWorkspace[]): AccountantWorkspace[] {
  return [...items.filter((w) => w.kind === 'solo'), ...items.filter((w) => w.kind !== 'solo')];
}

/** The workspace opened first: the one the token names, else the first (own) one. */
export function initialWorkspaceId(items: readonly AccountantWorkspace[]): string | null {
  const ordered = orderedWorkspaces(items);
  return (ordered.find((w) => w.active) ?? ordered[0])?.id ?? null;
}

/** The name to show; an unnamed workspace gets a generic word, never an id. */
export const workspaceName = (workspace: AccountantWorkspace, fallback: string): string =>
  workspace.name === null || workspace.name.trim() === '' ? fallback : workspace.name;

/** True when the slots are all taken (the bar and the note change). */
export const slotsFull = (slots: WorkspaceSlots): boolean =>
  slots.limit > 0 && slots.used >= slots.limit;

/** Share of the slots in use, 0 to 100, for the bar. */
export function slotsPercent(slots: WorkspaceSlots): number {
  if (slots.limit <= 0) return 0;
  return Math.min(100, Math.round((slots.used / slots.limit) * 100));
}

/** Where an accountant lands after starting to work on a client: the review of the return. */
export const CLIENT_LANDING = '/review';

/** Where the "back to my workspace" action goes. */
export const WORKSPACE_ROUTE = '/accountant/workspaces';

/** The refusals the switch can answer, all with texts in workspaceMessages. */
export const SWITCH_REFUSALS = [
  'client_not_found',
  'workspace_mismatch',
  'tier_required',
  'permission_missing',
  'not_implemented',
] as const;
