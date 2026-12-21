import type { Href } from 'expo-router';

/**
 * A route string that is only known at run time, as a router destination. The one place that casts.
 *
 * With Expo's typed routes (the git-ignored `.expo/types/router.d.ts`, written by the dev server) `Href` is a
 * union of the known paths and a plain string is not assignable to it; without that file (a clean checkout, CI)
 * `Href` is any string. So the cast is needed in the first case and flagged as unnecessary in the second, and
 * lint would depend on whether the file exists. Literal paths need no cast: they are valid either way.
 */
export function toHref(path: string): Href {
  // eslint-disable-next-line @typescript-eslint/no-unnecessary-type-assertion -- needed only when typed routes exist
  return path as Href;
}
