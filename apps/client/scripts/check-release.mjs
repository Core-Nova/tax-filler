#!/usr/bin/env node
/**
 * Keeps the release path consistent (R01, R04, MB10): eas.json profiles and channels, the runtime
 * version, the minimum-version flags (PV16), the update configuration and the icon files.
 *   node scripts/check-release.mjs        (also `pnpm --filter @taxfiller/client release:check`)
 */
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse as parseYaml } from 'yaml';
import { pngSize } from './lib/svgRaster.mjs';

const require = createRequire(import.meta.url);
const { PROFILES, updatesUrlVariable, withRelease } = require('../release/releaseConfig.js');
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const SEMVER = /^(\d+)\.(\d+)\.(\d+)$/;
const FLAGS = ['client.min_version_ios', 'client.min_version_android', 'client.min_version_web'];
const ICON_KEYS = [
  ['icon'],
  ['android', 'adaptiveIcon', 'foregroundImage'],
  ['android', 'adaptiveIcon', 'backgroundImage'],
  ['android', 'adaptiveIcon', 'monochromeImage'],
  ['web', 'favicon'],
];

function compareVersions(a, b) {
  const [x, y] = [a, b].map((v) => v.split('.').map(Number));
  return x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
}

export function checkProfiles(eas) {
  const problems = [];
  for (const [name, want] of Object.entries(PROFILES)) {
    const profile = eas.build?.[name];
    if (!profile) {
      problems.push(`eas.json: build profile "${name}" is missing`);
      continue;
    }
    if (profile.channel !== want.channel)
      problems.push(`eas.json: ${name} channel must be "${want.channel}"`);
    if (profile.env?.APP_ENV !== want.env)
      problems.push(`eas.json: ${name} env.APP_ENV must be "${want.env}"`);
  }
  for (const name of Object.keys(eas.build ?? {})) {
    if (!(name in PROFILES)) problems.push(`eas.json: unknown build profile "${name}"`);
  }
  if (eas.build?.development?.developmentClient !== true)
    problems.push('eas.json: development needs developmentClient');
  if (eas.build?.production?.distribution === 'internal')
    problems.push('eas.json: production must be a store build');
  if (/projectId|credentialsSource|ascAppId|serviceAccount/i.test(JSON.stringify(eas))) {
    problems.push('eas.json: no account, project or credential values in the repository');
  }
  if (eas.cli?.appVersionSource !== 'local')
    problems.push('eas.json: cli.appVersionSource must be "local" (app.json holds the version)');
  return problems;
}

export function checkRuntime({ release, appJson, registry }) {
  const problems = [];
  const min = release.minimumVersion;
  if (!SEMVER.test(min ?? '')) return [`release.json: minimumVersion "${min}" is not x.y.z`];
  for (const flag of FLAGS) {
    const variants = registry.flags?.[flag]?.variants ?? [];
    if (!variants.includes(min))
      problems.push(`flags/registry.yaml: ${flag} has no variant ${min}; add it`);
  }
  if (compareVersions(min, appJson.expo.version) > 0)
    problems.push(
      `release.json: minimumVersion ${min} is newer than expo.version ${appJson.expo.version}`,
    );
  const resolved = withRelease(appJson.expo, {}, release);
  if (resolved.runtimeVersion !== min)
    problems.push('runtimeVersion must equal release.json minimumVersion');
  return problems;
}

export function checkUpdates(appJson, release) {
  const problems = [];
  const text = JSON.stringify(appJson);
  if (/"(updates|owner)"|projectId/.test(text))
    problems.push(
      'app.json: updates, owner and projectId come from app.config.js and the environment',
    );
  const off = withRelease(appJson.expo, {}, release);
  if (off.updates.enabled !== false) problems.push('updates must stay off without an update URL');
  for (const { channel, env } of Object.values(PROFILES)) {
    const url = `https://updates.example.test/${env}`;
    const on = withRelease(appJson.expo, { APP_ENV: env, [updatesUrlVariable(env)]: url }, release);
    if (on.updates.url !== url)
      problems.push(`${env}: updates.url does not come from ${updatesUrlVariable(env)}`);
    if (on.updates.requestHeaders?.['expo-channel-name'] !== channel)
      problems.push(`${env}: channel header must be "${channel}"`);
  }
  return problems;
}

export function checkIcons(appJson, dir = root) {
  const problems = [];
  for (const keys of ICON_KEYS) {
    const file = keys.reduce((node, k) => node?.[k], appJson.expo);
    const full = file ? join(dir, file) : '';
    if (!file || !existsSync(full)) {
      problems.push(`app.json: ${keys.join('.')} points to a missing file`);
      continue;
    }
    const { width, height } = pngSize(readFileSync(full));
    const want = keys.at(-1) === 'favicon' ? 48 : 1024;
    if (width !== want || height !== want)
      problems.push(`${file}: ${width}x${height}, expected ${want}x${want}`);
  }
  return problems;
}

function readJson(dir, p) {
  return JSON.parse(readFileSync(join(dir, p), 'utf8'));
}

export function checkAll(dir = root) {
  const appJson = readJson(dir, 'app.json');
  const release = readJson(dir, 'release/release.json');
  const registry = parseYaml(readFileSync(join(dir, '../../flags/registry.yaml'), 'utf8'));
  return [
    ...checkProfiles(readJson(dir, 'eas.json')),
    ...checkRuntime({ release, appJson, registry }),
    ...checkUpdates(appJson, release),
    ...checkIcons(appJson, dir),
  ];
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const problems = checkAll();
  for (const p of problems) console.error(`release check: ${p}`);
  if (problems.length) process.exit(1);
  process.stdout.write(
    'release check: eas.json, runtimeVersion, update channels and icons are consistent',
  );
}
