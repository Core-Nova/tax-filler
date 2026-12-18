#!/usr/bin/env node
// CE03: every folder whose type (docs/engineering/service-types.yaml) has layers must have its layer
// check wired, with the rule set of that type:
//   Kotlin  - an architecture test calling assertArchitecture(ServiceType.<TYPE>, ...) from libs/testing,
//             with the enum constant whose label is the folder's type, and a freeze store;
//   Python  - [tool.importlinter] with a layers and an acyclic_siblings contract, run by CI (lint-imports);
//   TS      - .dependency-cruiser.cjs with the rules of the type, a depcruise script (with --ignore-known
//             when a baseline exists) and the CI step that runs it.
// Run: node scripts/check-layers.mjs (exit 1 and a list of gaps when one is missing).
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseTypes } from './check-docs.mjs';

const TYPES_FILE = 'docs/engineering/service-types.yaml';
const KOTLIN_TYPES_FILE =
  'libs/testing/src/main/kotlin/bg/taxfiller/testing/ServiceArchitecture.kt';
const CI_FILE = '.github/workflows/ci.yml';
const CLIENT_APP_RULES = 'scripts/lib/dependency-cruiser/client-app.cjs';
const BASELINE = '.dependency-cruiser-known-violations.json';

/** Types whose code is layered, and the dependency-cruiser rules a TypeScript folder of the type must have. */
export const LAYERED_TYPES = {
  'REST service': { ts: null, python: ['layers', 'acyclic_siblings'] },
  'rules engine': { ts: null, python: ['layers', 'acyclic_siblings'] },
  BFF: {
    ts: ['no-circular', 'services-not-from-routes', 'clients-not-from-routes-or-services-upward'],
    python: null,
  },
  'client app': {
    ts: [
      'no-circular',
      'feature-model-is-a-leaf',
      'feature-api-below-hooks',
      'feature-hooks-below-components',
      'feature-internals-are-private',
    ],
    python: null,
  },
};

const read = (root, path) => readFileSync(join(root, path), 'utf8');

/** The ServiceType constants of libs/testing: label (as in service-types.yaml) -> constant name. */
export function kotlinTypes(source) {
  const types = new Map();
  for (const match of source.matchAll(/^\s+([A-Z_]+)\("([^"]+)"\),?\s*$/gm))
    types.set(match[2], match[1]);
  return types;
}

function kotlinFiles(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((entry) => {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) return kotlinFiles(path);
    return entry.endsWith('.kt') ? [path] : [];
  });
}

function checkKotlin(root, folder, type, constants) {
  const expected = constants.get(type);
  if (!expected)
    return [`${folder}: no Kotlin layer rules for type "${type}" in ${KOTLIN_TYPES_FILE}`];
  const asked = new Set();
  for (const file of kotlinFiles(join(root, folder, 'src/test/kotlin'))) {
    for (const match of readFileSync(file, 'utf8').matchAll(
      /assertArchitecture\(\s*ServiceType\.([A-Z_]+)/g,
    )) {
      asked.add(match[1]);
    }
  }
  const problems = [];
  if (asked.size === 0)
    problems.push(`${folder}: no test calls assertArchitecture(ServiceType.${expected}, ...)`);
  for (const constant of asked) {
    if (constant !== expected)
      problems.push(`${folder}: asks for ServiceType.${constant}, its type is "${type}"`);
  }
  if (!existsSync(join(root, folder, 'src/test/resources/archunit_store/stored.rules'))) {
    problems.push(`${folder}: no ArchUnit freeze store (src/test/resources/archunit_store)`);
  }
  return problems;
}

function checkPython(root, folder, type, ci) {
  const required = LAYERED_TYPES[type].python;
  if (!required) return [`${folder}: no Python layer rules for type "${type}"`];
  const text = read(root, join(folder, 'pyproject.toml'));
  if (!text.includes('[tool.importlinter]'))
    return [`${folder}: pyproject.toml has no [tool.importlinter]`];
  const present = new Set([...text.matchAll(/^type\s*=\s*"([a-z_]+)"/gm)].map((match) => match[1]));
  const problems = required
    .filter((kind) => !present.has(kind))
    .map((kind) => `${folder}: no import-linter contract of type ${kind}`);
  if (!ci.includes('lint-imports')) problems.push(`${folder}: CI does not run lint-imports`);
  return problems;
}

/** Loads a dependency-cruiser config and the files it extends; returns the rule names and the files read. */
export function loadCruiserConfig(path) {
  const require = createRequire(path);
  const config = require(path);
  const files = [path];
  const names = new Set((config.forbidden ?? []).map((rule) => rule.name));
  const parents = [config.extends ?? []].flat();
  for (const parent of parents) {
    const parentPath = resolve(dirname(path), parent);
    const loaded = loadCruiserConfig(parentPath);
    loaded.names.forEach((name) => names.add(name));
    files.push(...loaded.files);
  }
  return { names, files };
}

function checkTypeScript(root, folder, type, ci) {
  const required = LAYERED_TYPES[type].ts;
  if (!required) return [`${folder}: no TypeScript layer rules for type "${type}"`];
  const configPath = join(root, folder, '.dependency-cruiser.cjs');
  if (!existsSync(configPath)) return [`${folder}: no .dependency-cruiser.cjs`];
  const problems = [];
  const { names, files } = loadCruiserConfig(configPath);
  for (const name of required.filter((rule) => !names.has(rule))) {
    problems.push(`${folder}: dependency-cruiser rule ${name} is missing`);
  }
  const shared = resolve(root, CLIENT_APP_RULES);
  if (type === 'client app' && !files.some((file) => resolve(file) === shared)) {
    problems.push(`${folder}: .dependency-cruiser.cjs does not extend ${CLIENT_APP_RULES}`);
  }
  const script = JSON.parse(read(root, join(folder, 'package.json'))).scripts?.depcruise ?? '';
  if (!script.includes('.dependency-cruiser.cjs')) problems.push(`${folder}: no depcruise script`);
  if (existsSync(join(root, folder, BASELINE)) && !script.includes('--ignore-known')) {
    problems.push(`${folder}: depcruise script ignores the baseline (add --ignore-known)`);
  }
  if (!ci.includes('run --if-present depcruise'))
    problems.push(`${folder}: CI does not run depcruise`);
  return problems;
}

function checkFolder(root, folder, type, context) {
  const dir = join(root, folder);
  if (existsSync(join(dir, 'build.gradle.kts')))
    return checkKotlin(root, folder, type, context.constants);
  if (existsSync(join(dir, 'pyproject.toml'))) return checkPython(root, folder, type, context.ci);
  if (existsSync(join(dir, 'package.json'))) return checkTypeScript(root, folder, type, context.ci);
  return [`${folder}: type "${type}" has layers, but no Gradle, Python or Node project was found`];
}

/** Lists every layered folder whose layer check is missing or does not match its type. */
export function checkLayers(root) {
  const { folders } = parseTypes(read(root, TYPES_FILE));
  const context = {
    constants: kotlinTypes(read(root, KOTLIN_TYPES_FILE)),
    ci: existsSync(join(root, CI_FILE)) ? read(root, CI_FILE) : '',
  };
  const problems = [];
  for (const [folder, type] of [...folders].sort(([a], [b]) => a.localeCompare(b))) {
    if (!(type in LAYERED_TYPES) || !existsSync(join(root, folder))) continue;
    problems.push(...checkFolder(root, folder, type, context));
  }
  return problems;
}

function main() {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  const problems = checkLayers(root);
  if (problems.length === 0) {
    console.log('layer checks: every layered folder has its check wired');
    return;
  }
  console.error(`layer checks: ${problems.length} gap(s)`);
  problems.forEach((problem) => console.error(`  ${problem}`));
  process.exitCode = 1;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
