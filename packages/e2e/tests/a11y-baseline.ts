/**
 * TP09: the known-violations baseline of the axe checks. Pure logic, no browser and no Playwright import, so it is
 * unit-tested with `node --test` (a11y-baseline.test.ts).
 *
 * A finding is one rule on one element of one screen. The baseline lists the findings that exist today and may only
 * shrink: a finding that is not in it fails the test; a finding that is in it but no longer seen is stale and is removed
 * by `pnpm a11y:baseline prune` (the file is never grown by hand or by the suite; the one exception is the first
 * `seed`, while `seeded` is false). Only rule ids, selectors and screen names are stored, never the text of a page.
 */
export interface Finding {
  /** `<project>:<path>` with ids in the path folded to `:id`, e.g. `desktop:/firm/clients/:id`. */
  screen: string;
  rule: string;
  /** The axe target of the element (frames joined with ` >> `). */
  selector: string;
}

export interface BaselineFile {
  /** False until the first live run has been seeded: then findings are reported as warnings, not failures. */
  seeded: boolean;
  /** The most entries the baseline may ever hold; lowered by `prune`, a unit test fails when entries exceed it. */
  ceiling: number;
  entries: Finding[];
}

export interface AxeLike {
  id: string;
  nodes: { target: unknown[] }[];
}

const ID_SEGMENT = /^(?:[0-9a-f]{8}-[0-9a-f-]{27}|[0-9a-f]{16,}|\d{2,})$/i;

/** `desktop` + `/firm/clients/3f2a...` -> `desktop:/firm/clients/:id`; query and hash are dropped. */
export function screenKey(project: string, url: string): string {
  let path: string;
  try {
    path = new URL(url).pathname;
  } catch {
    path = url;
  }
  const folded = path
    .split('/')
    .map((s) => (ID_SEGMENT.test(s) ? ':id' : s))
    .join('/');
  return `${project}:${folded.length > 1 ? folded.replace(/\/$/, '') : folded}`;
}

/** One finding per node of every violation. Shadow-DOM and frame targets are joined into one selector. */
export function findingsOf(screen: string, violations: AxeLike[]): Finding[] {
  const out: Finding[] = [];
  for (const v of violations) {
    for (const n of v.nodes) {
      out.push({
        screen,
        rule: v.id,
        selector: n.target.map((t) => (Array.isArray(t) ? t.join(' ') : String(t))).join(' >> '),
      });
    }
  }
  return out;
}

export const keyOf = (f: Finding): string => `${f.screen}\u0000${f.rule}\u0000${f.selector}`;

export function parseBaseline(text: string): BaselineFile {
  const raw = JSON.parse(text) as Partial<BaselineFile>;
  if (
    typeof raw.seeded !== 'boolean' ||
    typeof raw.ceiling !== 'number' ||
    !Array.isArray(raw.entries)
  ) {
    throw new Error('a11y baseline: expected { seeded, ceiling, entries }');
  }
  return { seeded: raw.seeded, ceiling: raw.ceiling, entries: raw.entries };
}

export interface Diff {
  /** Seen now, not in the baseline: these fail the test. */
  added: Finding[];
  /** In the baseline, not seen now (only meaningful for the screens that were scanned). */
  fixed: Finding[];
}

/** Compares what one scan saw on one screen with the baseline entries of that same screen. */
export function diffScreen(baseline: BaselineFile, screen: string, seen: Finding[]): Diff {
  const known = new Set(baseline.entries.filter((e) => e.screen === screen).map(keyOf));
  const now = new Set(seen.map(keyOf));
  return {
    added: dedupe(seen).filter((f) => !known.has(keyOf(f))),
    fixed: baseline.entries.filter((e) => e.screen === screen && !now.has(keyOf(e))),
  };
}

export function dedupe(list: Finding[]): Finding[] {
  const seen = new Set<string>();
  return list.filter((f) => !seen.has(keyOf(f)) && seen.add(keyOf(f)));
}

const order = (a: Finding, b: Finding) => keyOf(a).localeCompare(keyOf(b));

/**
 * Baseline after a run: of the screens that were scanned, only the entries still seen stay; entries of screens this
 * run did not scan are kept (a partial run never erases them). It never grows.
 */
export function prune(
  baseline: BaselineFile,
  observed: Finding[],
  scanned: Set<string>,
): BaselineFile {
  const now = new Set(observed.map(keyOf));
  const entries = baseline.entries
    .filter((e) => !scanned.has(e.screen) || now.has(keyOf(e)))
    .sort(order);
  return { seeded: baseline.seeded, ceiling: Math.min(baseline.ceiling, entries.length), entries };
}

/** The first baseline: allowed only while `seeded` is false. */
export function seed(baseline: BaselineFile, observed: Finding[]): BaselineFile {
  if (baseline.seeded)
    throw new Error('a11y baseline is already seeded; it can only shrink (use prune)');
  const entries = dedupe(observed).sort(order);
  return { seeded: true, ceiling: entries.length, entries };
}

/** What a test run must do with the finding of a screen: fail on new ones once seeded, only warn before. */
export function verdict(baseline: BaselineFile, diff: Diff): { fail: string[]; warn: string[] } {
  const lines = diff.added.map((f) => `${f.screen}: ${f.rule} on ${f.selector}`);
  return baseline.seeded ? { fail: lines, warn: [] } : { fail: [], warn: lines };
}
