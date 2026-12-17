import type { CaseTimeline, TimelineEntry } from '@taxfiller/api-types';

/** One version of the case to pick: the changes that made it, the time of the last one and who made them. */
export interface VersionPoint {
  version: number;
  /** Time of the last change of this version; absent for the start (version 0) or a version the history lacks. */
  at?: string | undefined;
  entries: TimelineEntry[];
  roles: TimelineEntry['actorRole'][];
}

/** Two versions to compare, the earlier first. */
export interface VersionPair {
  from: number;
  to: number;
}

/**
 * The versions to pick from, newest first: every version a change produced, the current one (even when the history
 * has nothing for it) and the start (version 0). Entries without a version (none today) are left out.
 */
export function pointsOf(timeline: CaseTimeline): VersionPoint[] {
  const byVersion = new Map<number, TimelineEntry[]>();
  byVersion.set(0, []);
  byVersion.set(timeline.caseVersion, byVersion.get(timeline.caseVersion) ?? []);
  for (const entry of timeline.entries) {
    if (entry.caseVersion === undefined || entry.caseVersion > timeline.caseVersion) continue;
    byVersion.set(entry.caseVersion, [...(byVersion.get(entry.caseVersion) ?? []), entry]);
  }
  return [...byVersion.entries()]
    .sort(([a], [b]) => b - a)
    .map(([version, entries]) => ({
      version,
      at: entries[entries.length - 1]?.at,
      entries,
      roles: [...new Set(entries.map((e) => e.actorRole))],
    }));
}

/** What opens first: the version before the current one against the current one. */
export function defaultSelection(points: VersionPoint[]): number[] {
  const [latest, previous] = points;
  return latest && previous ? [previous.version, latest.version] : [];
}

/** A tap on a version: off when it was picked, else picked; a third pick replaces the first one picked. */
export function toggleSelection(selected: number[], version: number): number[] {
  if (selected.includes(version)) return selected.filter((v) => v !== version);
  return [...selected, version].slice(-2);
}

/** The two picked versions, earlier first; none until two are picked. */
export function pairOf(selected: number[]): VersionPair | undefined {
  if (selected.length !== 2) return undefined;
  const [a = 0, b = 0] = selected;
  return { from: Math.min(a, b), to: Math.max(a, b) };
}

/**
 * The version "Restore" brings back: the earlier of the pair, when it is not the current version and the history can
 * rebuild the answers. A delegate without write access is refused by the server, not here.
 */
export function restoreTarget(
  pair: VersionPair | undefined,
  timeline: CaseTimeline,
): number | undefined {
  if (!pair || !timeline.complete || pair.from >= timeline.caseVersion) return undefined;
  return pair.from;
}

/** Catalogue keys of a change's kind and of the actor's role. */
export const kindKey = (kind: TimelineEntry['kind']) => `history.kind.${kind}`;
export const roleKey = (role: TimelineEntry['actorRole']) => `history.role.${role}`;

/** An answer as one line: text as it is, a list joined, a yes/no or a group of fields as `key: value` pairs. */
export function answerText(value: unknown, yes: string, no: string): string {
  if (value === undefined || value === null) return '—';
  if (typeof value === 'boolean') return value ? yes : no;
  if (typeof value === 'string' || typeof value === 'number') return String(value);
  if (Array.isArray(value)) return value.map((v) => answerText(v, yes, no)).join(', ');
  if (typeof value === 'object') {
    return Object.entries(value as Record<string, unknown>)
      .map(([k, v]) => `${k}: ${answerText(v, yes, no)}`)
      .join('; ');
  }
  return '—';
}
