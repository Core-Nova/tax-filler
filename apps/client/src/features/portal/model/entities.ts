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

/** Entity ids remembered on the device, newest first (AF27); a few, so a person in several portals keeps each choice. */
export const RECENT_ENTITY_LIMIT = 20;

/** Storage key of the remembered entity ids (ids only: no names, nothing personal). */
export const ENTITY_CHOICE_KEY = 'tf.portal.entity';

/** More than one entity: the header switcher shows (AF27). */
export function needsEntityChoice(entities: PortalEntity[]): boolean {
  return entities.length > 1;
}

/** The current entity: the most recently chosen one the contact still has, else the first. */
export function currentEntity(
  entities: PortalEntity[],
  recent: readonly string[],
): PortalEntity | undefined {
  for (const id of recent) {
    const found = entities.find((e) => e.id === id);
    if (found) return found;
  }
  return entities[0];
}

/** The remembered ids after choosing [id]: it goes first, a repeat is dropped, the oldest fall off. */
export function rememberEntity(recent: readonly string[], id: string): string[] {
  return [id, ...recent.filter((r) => r !== id)].slice(0, RECENT_ENTITY_LIMIT);
}

/** The stored list, or none when it is missing or not a list of strings. */
export function parseRecentEntities(raw: string | null): string[] {
  if (!raw) return [];
  try {
    const value: unknown = JSON.parse(raw);
    if (!Array.isArray(value)) return [];
    return value.filter((v): v is string => typeof v === 'string').slice(0, RECENT_ENTITY_LIMIT);
  } catch {
    return [];
  }
}

/**
 * The client group shown is one private person (every entity of it of kind `person`): the portal Home is then the
 * individual journey (AF59); a company, a sole trader or a group with several entities keeps the to-do list.
 */
export function isPrivatePerson(entities: PortalEntity[], client?: string): boolean {
  const shown = client ? entities.filter((e) => e.clientId === client) : entities;
  return shown.length > 0 && shown.every((e) => e.kind === 'person');
}
