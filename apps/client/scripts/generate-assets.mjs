#!/usr/bin/env node
/**
 * Renders the app icons and splash images from the SVG sources in assets/source (R01).
 *   node scripts/generate-assets.mjs
 * Output files keep the names app.json refers to. Nothing is downloaded.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { encodePng, renderRgba } from './lib/svgRaster.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

/** source svg, output png, size in pixels */
export const ASSETS = [
  ['icon.svg', 'icon.png', 1024],
  ['icon.svg', 'favicon.png', 48],
  ['android-foreground.svg', 'android-icon-foreground.png', 1024],
  ['android-background.svg', 'android-icon-background.png', 1024],
  ['android-monochrome.svg', 'android-icon-monochrome.png', 1024],
  ['splash.svg', 'splash-icon.png', 1024],
  ['splash-dark.svg', 'splash-icon-dark.png', 1024],
];

export function generate(dir = join(root, 'assets')) {
  mkdirSync(dir, { recursive: true });
  for (const [source, output, size] of ASSETS) {
    const svg = readFileSync(join(dir, 'source', source), 'utf8');
    writeFileSync(join(dir, output), encodePng(renderRgba(svg, size), size));
    process.stdout.write(`${source} -> assets/${output} (${size}px)` + '\n');
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) generate();
