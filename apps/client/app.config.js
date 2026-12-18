'use strict';
/* eslint-disable @typescript-eslint/no-require-imports -- Expo loads this file as CommonJS */
const { withRelease } = require('./release/releaseConfig');
const { withSplash } = require('./release/splash');

/** Static fields stay in app.json; build, update, splash and environment fields are added here (R01, R04). */
module.exports = ({ config }) => withSplash(withRelease(config));
