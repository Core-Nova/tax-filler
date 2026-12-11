import type { PortalEntity } from './types';

/** The distinct client groups of the contact's entities, in the order they came. */
export function clientIds(entities: PortalEntity[]): string[] {
  return [...new Set(entities.map((e) => e.clientId))];
}

/** More than one client group: the BFF needs `client` (else 400 `client_required`) and the switcher shows. */
export function needsChoice(entities: PortalEntity[]): boolean {
  return clientIds(entities).length > 1;
}

/** The client group to send: the chosen one when it is the contact's, else the first; undefined with only one. */
export function clientOf(entities: PortalEntity[], chosen?: string): string | undefined {
  const ids = clientIds(entities);
  if (ids.length < 2) return undefined;
  return chosen && ids.includes(chosen) ? chosen : ids[0];
}

/** The entity names of a client group, for the switcher label. */
export function groupLabel(entities: PortalEntity[], clientId: string): string {
  return entities
    .filter((e) => e.clientId === clientId)
    .map((e) => e.name)
    .join(', ');
}
