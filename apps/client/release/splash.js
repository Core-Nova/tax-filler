'use strict';
/** Splash screen colours of the design language: paper (light) and night (dark), see src/theme/tokens.ts. */
const SPLASH = {
  image: './assets/splash-icon.png',
  imageWidth: 200,
  resizeMode: 'contain',
  backgroundColor: '#FAF9F6',
  dark: { image: './assets/splash-icon-dark.png', backgroundColor: '#12131F' },
};

/** Adds the splash plugin once; plugins from app.json (for example camera, notifications) stay as they are. */
function withSplash(config) {
  const plugins = config.plugins ?? [];
  const has = plugins.some((p) => (Array.isArray(p) ? p[0] : p) === 'expo-splash-screen');
  return has ? config : { ...config, plugins: [...plugins, ['expo-splash-screen', SPLASH]] };
}

module.exports = { SPLASH, withSplash };
