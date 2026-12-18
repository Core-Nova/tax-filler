import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { checkAll, checkProfiles, checkRuntime, checkUpdates } from '../scripts/check-release.mjs';
import { encodePng, pngSize, renderRgba } from '../scripts/lib/svgRaster.mjs';

const require = createRequire(import.meta.url);
const { PROFILES, withRelease } = require('../release/releaseConfig.js');
const { withSplash } = require('../release/splash.js');

const json = (p: string) => JSON.parse(readFileSync(join(__dirname, '..', p), 'utf8'));
const appJson = json('app.json');
const eas = json('eas.json');
const release = json('release/release.json');

describe('release path consistency (R01, R04, MB10)', () => {
  it('the checked-in files have no problems', () => {
    expect(checkAll()).toEqual([]);
  });

  it('maps development, preview and production to dev, staging and prod channels', () => {
    expect(eas.build.development.channel).toBe('dev');
    expect(eas.build.preview.channel).toBe('staging');
    expect(eas.build.production.channel).toBe('prod');
    expect(Object.keys(eas.build).sort()).toEqual(Object.keys(PROFILES).sort());
  });

  it('reports a wrong channel, a missing profile and credentials in eas.json', () => {
    const broken = structuredClone(eas);
    broken.build.preview.channel = 'prod';
    delete broken.build.production;
    broken.submit = { production: { ios: { ascAppId: '123' } } };
    const problems: string[] = checkProfiles(broken);
    expect(problems).toContain('eas.json: preview channel must be "staging"');
    expect(problems).toContain('eas.json: build profile "production" is missing');
    expect(problems.some((p) => p.includes('no account, project or credential'))).toBe(true);
  });

  it('ties runtimeVersion to the minimum version of the PV16 flags', () => {
    expect(withRelease(appJson.expo, {}, release).runtimeVersion).toBe(release.minimumVersion);
    const registry = { flags: { 'client.min_version_ios': { variants: ['0.0.0'] } } };
    const problems: string[] = checkRuntime({ release, appJson, registry });
    expect(problems.some((p) => p.includes('client.min_version_ios has no variant'))).toBe(true);
    const newer = checkRuntime({ release: { minimumVersion: '9.0.0' }, appJson, registry });
    expect(newer.some((p: string) => p.includes('newer than expo.version'))).toBe(true);
  });

  it('reads update URLs and the channel from the environment, never from app.json', () => {
    for (const { channel, env } of Object.values(PROFILES) as { channel: string; env: string }[]) {
      const url = `https://updates.example.test/${env}`;
      const config = withRelease(
        appJson.expo,
        { APP_ENV: env, [`EXPO_UPDATES_URL_${env.toUpperCase()}`]: url },
        release,
      );
      expect(config.updates.url).toBe(url);
      expect(config.updates.requestHeaders['expo-channel-name']).toBe(channel);
      expect(config.extra.appEnv).toBe(env);
    }
    expect(withRelease(appJson.expo, {}, release).updates).toEqual({ enabled: false });
    expect(withRelease(appJson.expo, { EAS_PROJECT_ID: 'x' }, release).extra.eas.projectId).toBe(
      'x',
    );
  });

  it('flags a hard-coded update URL in app.json', () => {
    const hard = { expo: { ...appJson.expo, updates: { url: 'https://u.expo.dev/abc' } } };
    expect(checkUpdates(hard, release).length).toBeGreaterThan(0);
  });

  it('adds the splash plugin once and keeps the other plugins', () => {
    const once = withSplash({ plugins: ['expo-router'] });
    expect(once.plugins[0]).toBe('expo-router');
    expect(
      once.plugins.filter((p: unknown) => Array.isArray(p) && p[0] === 'expo-splash-screen'),
    ).toHaveLength(1);
    expect(withSplash(once).plugins).toHaveLength(2);
  });
});

const svg = (body: string) => `<svg viewBox="0 0 64 64">${body}</svg>`;
const px = (buf: Buffer, size: number, x: number, y: number) => [
  ...buf.subarray((y * size + x) * 4, (y * size + x) * 4 + 4),
];

describe('icon rendering from the SVG sources', () => {
  it('paints shapes in order and leaves the rest transparent', () => {
    const buf = renderRgba(
      svg(
        '<rect x="8" y="8" width="48" height="48" rx="8" fill="#4338CA"/><circle cx="32" cy="32" r="10" fill="#fff"/>',
      ),
      64,
    );
    expect(px(buf, 64, 32, 32)).toEqual([255, 255, 255, 255]);
    expect(px(buf, 64, 12, 32)).toEqual([0x43, 0x38, 0xca, 255]);
    expect(px(buf, 64, 2, 2)[3]).toBe(0);
    expect(px(buf, 64, 8, 8)[3]).toBe(0); // rounded corner
  });

  it('erases with data-erase', () => {
    const buf = renderRgba(
      svg(
        '<rect x="0" y="0" width="64" height="64" fill="#fff"/><circle cx="32" cy="32" r="10" fill="#000" data-erase="1"/>',
      ),
      64,
    );
    expect(px(buf, 64, 32, 32)[3]).toBe(0);
    expect(px(buf, 64, 4, 4)[3]).toBe(255);
  });

  it('refuses what it cannot draw', () => {
    expect(() => renderRgba(svg('<path d="M0 0"/>'), 8)).toThrow(/Unsupported svg element/);
    expect(() => renderRgba(svg('<rect width="4" height="4" fill="url(#a)"/>'), 8)).toThrow(
      /Unsupported fill/,
    );
  });

  it('writes a PNG whose header carries the size', () => {
    const png = encodePng(renderRgba(svg('<rect width="64" height="64" fill="#fff"/>'), 16), 16);
    expect(pngSize(png)).toEqual({ width: 16, height: 16 });
  });
});
