import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  OPEN_SEGMENTS,
  SENSITIVE_SEGMENTS,
  isSensitivePath,
  shouldBlockCapture,
} from '../src/features/appLock/model/sensitiveScreens';

const APP_DIR = join(__dirname, '..', 'src', 'app');

/** First path segment of every route file or folder under src/app: `documents/camera.tsx` is `documents`, `index.tsx` is home. */
function topLevelRoutes(): string[] {
  const names = readdirSync(APP_DIR, { withFileTypes: true })
    .map((e) => (e.isDirectory() ? e.name : e.name.replace(/\.tsx?$/, '')))
    .filter((n) => !n.startsWith('+') && !n.startsWith('_'));
  return names.map((n) => (n === 'index' ? '' : n));
}

describe('screens kept out of screenshots (MB11)', () => {
  it('every top-level route is classified as sensitive or open', () => {
    const known = new Set<string>([...SENSITIVE_SEGMENTS, ...OPEN_SEGMENTS]);
    const unclassified = topLevelRoutes().filter((r) => !known.has(r));
    expect(unclassified).toEqual([]);
  });

  it('no listed route is gone, and none is in both lists', () => {
    const routes = new Set(topLevelRoutes());
    for (const s of [...SENSITIVE_SEGMENTS, ...OPEN_SEGMENTS]) expect(routes.has(s), s).toBe(true);
    const open = new Set<string>(OPEN_SEGMENTS);
    expect(SENSITIVE_SEGMENTS.filter((s) => open.has(s))).toEqual([]);
  });

  it('tax data, documents and firm client files are sensitive', () => {
    for (const p of [
      '/',
      '/interview/abc',
      '/documents',
      '/documents/camera',
      '/review',
      '/prepared',
      '/firm/record/clients/1',
      '/firm/inbox',
      '/portal/documents',
      '/account',
      '/history?x=1',
    ]) {
      expect(isSensitivePath(p), p).toBe(true);
    }
  });

  it('sign-in and system screens are not, and an unknown route is', () => {
    for (const p of ['/sign-up', '/forgot-password', '/update-app', '/auth/callback']) {
      expect(isSensitivePath(p), p).toBe(false);
    }
    expect(isSensitivePath('/something-new')).toBe(true);
  });

  it('blocks only with the flag on and a platform that can', () => {
    expect(shouldBlockCapture(true, true, '/documents')).toBe(true);
    expect(shouldBlockCapture(false, true, '/documents')).toBe(false);
    expect(shouldBlockCapture(true, false, '/documents')).toBe(false);
    expect(shouldBlockCapture(true, true, '/sign-up')).toBe(false);
  });
});
