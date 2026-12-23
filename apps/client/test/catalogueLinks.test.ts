import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { redirectSystemPath } from '../src/app/+native-intent';
import { resolveLink } from '../src/features/links/model/deepLink';

/**
 * Every link notification-service can put in a push (`data.url`) or a notice must open a screen this app has: the
 * catalogue's `link` and `home` paths, with the `{ref}` parts filled with an id, go through the parser and land on a
 * route file under `src/app`. A new catalogue key with a path the app does not know fails here, not on a phone.
 */
const CATALOGUE = join(
  __dirname,
  '../../../services/notification-service/catalogue/notifications.yaml',
);
const APP = join(__dirname, '../src/app');
const ID = '3f2b8c1e-9d4a-4c55-8a10-5b7e2d9c6f01';

function catalogueLinks(): string[] {
  const text = readFileSync(CATALOGUE, 'utf8');
  const links = text.split('\n').flatMap((line) => {
    const match = /^(?:link|member|contact|account): (\/\S+)$/.exec(line.trim());
    return match?.[1] ? [match[1]] : [];
  });
  return [...new Set(links)];
}

const fill = (path: string) => path.replace(/\{[A-Za-z]+\}/g, ID);

/** The route file for one directory step: the exact name, else a dynamic `[param]` entry. */
function step(dir: string, segment: string): string | null {
  if (existsSync(join(dir, segment)) || existsSync(join(dir, `${segment}.tsx`))) return segment;
  const dynamic = readdirSync(dir).find((name) => /^\[[^\].]+\](\.tsx)?$/.test(name));
  return dynamic ?? null;
}

/** True when expo-router has a file for the route (query left out). */
function routeExists(route: string): boolean {
  const [path = ''] = route.split('?');
  const segments = path.split('/').filter(Boolean);
  let dir = APP;
  for (const [i, segment] of segments.entries()) {
    const name = step(dir, segment);
    if (!name) return false;
    if (i === segments.length - 1) {
      const base = name.replace(/\.tsx$/, '');
      return existsSync(join(dir, `${base}.tsx`)) || existsSync(join(dir, base, 'index.tsx'));
    }
    dir = join(dir, name.replace(/\.tsx$/, ''));
  }
  return existsSync(join(dir, 'index.tsx'));
}

describe('notification catalogue links', () => {
  const links = catalogueLinks();

  it('reads the catalogue', () => {
    expect(links.length).toBeGreaterThan(20);
    expect(links).toContain('/portal/messages/{threadId}');
  });

  it.each(catalogueLinks())('%s opens a screen of the app', (link) => {
    const route = resolveLink(fill(link));
    expect(route, `no route for ${link}`).not.toBeNull();
    expect(routeExists(route as string), `${String(route)} has no file under src/app`).toBe(true);
  });

  it.each(catalogueLinks())(
    '%s on the app scheme opens the same screen at a cold start',
    (link) => {
      const path = fill(link);
      expect(redirectSystemPath({ path: `taxfiller:/${path}`, initial: true })).toBe(
        resolveLink(path),
      );
    },
  );
});
