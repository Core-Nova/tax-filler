'use strict';
/* eslint-disable @typescript-eslint/no-require-imports -- Metro loads this file as CommonJS */
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);
const minifier = config.transformer.minifierConfig ?? {};

// Bundle size (MB07): Metro's default minifier output escapes every non-ASCII character as \uXXXX. The Bulgarian
// message tables are mostly Cyrillic, so each letter took 6 bytes instead of 2 (UTF-8). The page declares
// <meta charset="utf-8">, which is the encoding browsers use for its scripts; Hermes reads UTF-8 source.
config.transformer.minifierConfig = {
  ...minifier,
  output: { ...minifier.output, ascii_only: false },
};

module.exports = config;
