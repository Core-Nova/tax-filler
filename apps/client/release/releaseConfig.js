'use strict';
/* eslint-disable @typescript-eslint/no-require-imports -- Expo loads this file as CommonJS */
/**
 * Release path of the app (R01, R04, MB10): which EAS build profile belongs to which update
 * channel and environment, and how `app.config.js` turns that into the `updates` and
 * `runtimeVersion` fields. Plain CommonJS so that Expo, the check script and the tests share it.
 *
 * No account, project or URL is written here: the owner supplies them through environment
 * variables (see README, "Release path").
 */
const fs = require('node:fs');
const path = require('node:path');

/** EAS build profile -> update channel and environment name (APP_ENV). */
const PROFILES = {
  development: { channel: 'dev', env: 'dev' },
  preview: { channel: 'staging', env: 'staging' },
  production: { channel: 'prod', env: 'prod' },
};

/** Environment variable that holds the update manifest URL of an environment. */
function updatesUrlVariable(env) {
  return `EXPO_UPDATES_URL_${env.toUpperCase()}`;
}

/** `release.json`: `minimumVersion` is the oldest app version the BFF serves and the runtime version. */
function readRelease(dir = __dirname) {
  return JSON.parse(fs.readFileSync(path.join(dir, 'release.json'), 'utf8'));
}

/** The environment of this run; anything but dev, staging and prod falls back to dev. */
function environmentOf(source) {
  const env = String(source.APP_ENV ?? 'dev').toLowerCase();
  return Object.values(PROFILES).some((p) => p.env === env) ? env : 'dev';
}

/**
 * The `updates` block of an environment. Without a URL from the environment the over-the-air
 * updates stay off, so a plain `expo start` or a build without an Expo project never reaches out.
 */
function updatesFor(env, source) {
  const profile = Object.values(PROFILES).find((p) => p.env === env);
  const url = source[updatesUrlVariable(env)];
  if (!url) return { enabled: false };
  return {
    enabled: true,
    url,
    checkAutomatically: 'ON_LOAD',
    fallbackToCacheTimeout: 0,
    requestHeaders: { 'expo-channel-name': profile.channel },
  };
}

/** Adds runtimeVersion, updates and the optional EAS project id to a static Expo config. */
function withRelease(config, source = process.env, release = readRelease()) {
  const env = environmentOf(source);
  const extra = { ...(config.extra ?? {}), appEnv: env };
  if (source.EAS_PROJECT_ID) extra.eas = { projectId: source.EAS_PROJECT_ID };
  const result = {
    ...config,
    runtimeVersion: release.minimumVersion,
    updates: updatesFor(env, source),
    extra,
  };
  if (source.EXPO_OWNER) result.owner = source.EXPO_OWNER;
  return result;
}

module.exports = {
  PROFILES,
  updatesUrlVariable,
  readRelease,
  environmentOf,
  updatesFor,
  withRelease,
};
