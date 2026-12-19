// SARIF 2.1.0 helpers for `pnpm lint --reports` (CE10): a small writer for our own checks and for tools whose JSON we
// convert, a path normaliser (reports hold repository-relative paths, never absolute ones) and a merge for
// per-module reports (detekt writes one file per Gradle module).
// No dependencies: scripts/lint.mjs runs before anything is installed.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

export const SARIF_VERSION = '2.1.0';
export const SARIF_SCHEMA = 'https://json.schemastore.org/sarif-2.1.0.json';
const LEVELS = new Set(['error', 'warning', 'note', 'none']);
const MAX_MESSAGE = 1000;

/**
 * A path as the repository-relative form with `/` separators, or null when it lies outside `root`
 * (or is empty). Accepts file: URIs, Windows and POSIX absolute paths and relative paths.
 */
export function toRepoPath(raw, root) {
  if (typeof raw !== 'string' || raw === '') return null;
  let path = raw.replaceAll('\\', '/');
  if (/^file:\/\//i.test(path))
    path = decodeURIComponent(path.replace(/^file:\/\/(localhost)?/i, ''));
  path = path.replace(/^\/(?=[A-Za-z]:\/)/, ''); // file:///C:/x leaves /C:/x
  const base = root.replaceAll('\\', '/').replace(/\/+$/, '');
  const absolute = /^([A-Za-z]:)?\//.test(path);
  if (absolute) {
    const inside = path.toLowerCase().startsWith(`${base.toLowerCase()}/`);
    return inside ? path.slice(base.length + 1) : null;
  }
  const clean = path.replace(/^(\.\/)+/, '');
  return clean.split('/').includes('..') ? null : clean;
}

/** One result; `file` must already be repository-relative (use toRepoPath). A missing file gives no locations. */
export function sarifResult({
  ruleId,
  level = 'error',
  message,
  file = null,
  line = null,
  column = null,
}) {
  const result = {
    ruleId: String(ruleId),
    level: LEVELS.has(level) ? level : 'error',
    message: { text: String(message).slice(0, MAX_MESSAGE) },
    locations: [],
  };
  if (file) {
    const region = line ? { startLine: line, ...(column ? { startColumn: column } : {}) } : null;
    result.locations.push({
      physicalLocation: {
        artifactLocation: { uri: file, uriBaseId: '%SRCROOT%' },
        ...(region ? { region } : {}),
      },
    });
  }
  return result;
}

/** A complete SARIF log with one run. `rules` is derived from the results unless given. */
export function sarifLog({ tool, results, rules }) {
  const ids = [...new Set(results.map((r) => r.ruleId))].sort();
  return {
    $schema: SARIF_SCHEMA,
    version: SARIF_VERSION,
    runs: [
      {
        tool: {
          driver: {
            name: tool,
            informationUri: 'https://github.com/Core-Nova/tax-filler',
            rules: rules ?? ids.map((id) => ({ id })),
          },
        },
        originalUriBaseIds: { '%SRCROOT%': { description: { text: 'repository root' } } },
        results,
      },
    ],
  };
}

export function writeSarif(file, log) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify(log, null, 2)}\n`);
}

/** Problems of a log against the parts of SARIF 2.1.0 that we rely on (empty when valid). */
export function sarifProblems(log) {
  const problems = [];
  if (log?.version !== SARIF_VERSION) problems.push('version must be 2.1.0');
  if (!Array.isArray(log?.runs) || log.runs.length === 0) return [...problems, 'runs is empty'];
  log.runs.forEach((run, i) => {
    if (!run.tool?.driver?.name) problems.push(`runs[${i}].tool.driver.name is missing`);
    if (!Array.isArray(run.results)) problems.push(`runs[${i}].results is not an array`);
    for (const r of run.results ?? []) problems.push(...resultProblems(r, i));
  });
  return problems;
}

function resultProblems(result, runIndex) {
  const problems = [];
  const at = `runs[${runIndex}].results`;
  if (!result.ruleId) problems.push(`${at}: ruleId is missing`);
  if (!LEVELS.has(result.level)) problems.push(`${at}: level ${result.level} is not valid`);
  if (!result.message?.text) problems.push(`${at}: message.text is missing`);
  for (const loc of result.locations ?? []) {
    const uri = loc.physicalLocation?.artifactLocation?.uri;
    if (!uri) problems.push(`${at}: location without a uri`);
    else if (/^([A-Za-z]:|\/|file:)/.test(uri)) problems.push(`${at}: absolute path ${uri}`);
  }
  return problems;
}

/**
 * Rewrites every uri of a foreign SARIF log (ruff, detekt) to a repository-relative path. A location outside the
 * repository is dropped. Returns a new log; the input is not changed.
 */
export function relativizeSarif(log, root) {
  const copy = structuredClone(log);
  for (const run of copy.runs ?? []) {
    delete run.originalUriBaseIds;
    for (const result of run.results ?? []) {
      result.locations = (result.locations ?? [])
        .map((loc) => relativizeLocation(loc, root))
        .filter(Boolean);
    }
    for (const artifact of run.artifacts ?? []) {
      const uri = toRepoPath(artifact.location?.uri, root);
      if (uri) artifact.location = { uri };
      else delete artifact.location;
    }
  }
  return copy;
}

function relativizeLocation(location, root) {
  const art = location.physicalLocation?.artifactLocation;
  if (!art) return location;
  const uri = toRepoPath(art.uri, root);
  if (!uri) return null;
  art.uri = uri;
  art.uriBaseId = '%SRCROOT%';
  return location;
}

/** One log from many (detekt, one per module): the runs of the first tool get all results; rules are united. */
export function mergeSarif(logs, tool) {
  const results = [];
  const rules = new Map();
  for (const log of logs) {
    for (const run of log.runs ?? []) {
      results.push(...(run.results ?? []));
      for (const rule of run.tool?.driver?.rules ?? []) rules.set(rule.id, rule);
    }
  }
  return sarifLog({ tool, results, rules: [...rules.values()] });
}

/** ESLint's JSON formatter output (an array of file results) as SARIF results. */
export function resultsFromEslintJson(files, root) {
  const results = [];
  for (const entry of files) {
    const file = toRepoPath(entry.filePath, root);
    for (const m of entry.messages ?? []) {
      results.push(
        sarifResult({
          ruleId: m.ruleId ?? 'eslint.fatal',
          level: m.severity === 2 ? 'error' : 'warning',
          message: m.message,
          file,
          line: m.line,
          column: m.column,
        }),
      );
    }
  }
  return results;
}

const PATH_IN_LINE = /(?:^|[\s("'])((?:[\w@.-]+\/)+[\w@.-]+)(?::(\d+))?/;

/**
 * Results for a check that only prints text: one result per non-empty line, with the first repository path found in
 * the line (`exists` says whether a path is a real file, so prose such as "and/or" gives no location).
 */
export function resultsFromLines(ruleId, lines, exists, cap = 200) {
  const results = [];
  for (const raw of lines) {
    const line = raw.trim();
    if (line === '' || results.length >= cap) continue;
    const m = PATH_IN_LINE.exec(line);
    const file = m && exists(m[1]) ? m[1] : null;
    results.push(
      sarifResult({
        ruleId,
        message: line,
        file,
        line: file && m[2] ? Number(m[2]) : null,
      }),
    );
  }
  return results;
}
