// Unused-export check (MB07), pure parts. A named export is unused when its name appears as a whole word in no other
// file of the app (sources, tests, configs). Deliberately coarse: a same-named identifier elsewhere counts as a use, so it
// never reports a false positive; knip (CE05) can replace it when it is installed.

const DECLARATION =
  /^export\s+(?:declare\s+)?(?:abstract\s+)?(?:async\s+)?(?:const enum|const|let|var|function\*?|class|enum|interface|type)\s+([A-Za-z_$][\w$]*)/gm;
const LIST = /^export\s+(?:type\s+)?\{([^}]*)\}/gm;

/** Source text without block comments and line comments, so a name in prose does not count as a use. */
export function withoutComments(text) {
  return text.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');
}

/** The named exports of one file (default exports are not checked). */
export function exportedNames(text) {
  const code = withoutComments(text);
  const names = new Set();
  for (const m of code.matchAll(DECLARATION)) names.add(m[1]);
  for (const m of code.matchAll(LIST)) {
    for (const part of m[1].split(',')) {
      const piece = part.trim().replace(/^type\s+/, '');
      const exported = piece.split(/\s+as\s+/).pop();
      if (exported && exported !== 'default' && /^[A-Za-z_$][\w$]*$/.test(exported))
        names.add(exported);
    }
  }
  return [...names];
}

/** Whether the name occurs as a whole word in the text. */
export function mentions(text, name) {
  const escaped = name.replace(/\$/g, '\\$');
  return new RegExp(`(?<![\\w$])${escaped}(?![\\w$])`).test(text);
}

/**
 * files: [{ path, text }] (every file that may use an export); checked: paths whose exports are checked.
 * Returns sorted "path#name" keys of the exports no other file mentions.
 */
export function unusedExports(files, checked) {
  const code = new Map(files.map((f) => [f.path, withoutComments(f.text)]));
  const found = [];
  for (const file of files) {
    if (!checked(file.path)) continue;
    for (const name of exportedNames(file.text)) {
      const used = files.some((o) => o.path !== file.path && mentions(code.get(o.path), name));
      if (!used) found.push(`${file.path}#${name}`);
    }
  }
  return found.sort();
}

/** Findings that are not in the baseline (new) and baseline entries that no longer occur (stale: shrink the file). */
export function againstBaseline(found, baseline) {
  const known = new Set(baseline);
  const now = new Set(found);
  return {
    fresh: found.filter((k) => !known.has(k)),
    stale: baseline.filter((k) => !now.has(k)),
  };
}
