// The table behind `pnpm lint` (CE10): every linter and repository check, how to run it, which files make it relevant
// (the CI path filter), which CI job runs it and which SARIF report it writes. The inventory in
// docs/engineering/linting.md is generated from the same facts; a test keeps both in step.
// No dependencies and no imports of other scripts: scripts/ci-affected.mjs reads it before `pnpm install`.
//
// Fields
//   id        short name, also the SARIF file name (build/reports/sarif/<id>.sarif)
//   run       shell command line, run from the repository root (or `cwd`)
//   paths     files that make the check relevant: the CI path filter
//   ci        'lint'  = the CI job `lint` runs it (ci-affected lists it in its `lint` output)
//             '<job>' = an existing CI job already runs it (ci-affected selects that job by the same kind of file)
//             null    = not run in CI (needs the owner's tools or a local stack)
//   tool      what must be installed, checked by a probe in scripts/lint.mjs; null = nothing beyond node and the repo
//   hint      how to install the tool (printed in the skip line)
//   ciTool    true when the CI job named in `ci` has the tool, so a skip there is a failure with --strict
//   skipExit  exit code with which the command itself says "tool not installed" (the CE08 wrappers use 2)
//   disabled  a reason when the check is switched off for now: reported as a skip, never run
//   reports   extra commands for `--reports` that produce a native SARIF (or JSON to convert); see scripts/lint.mjs

const NOT_DOCS = /^(?!docs\/)(?!.*\.md$)/;
const KOTLIN =
  /\.(kt|kts)$|^(buildSrc|gradle|config\/detekt|tools\/detekt-rules)\/|detekt-baseline\.xml$|^\.editorconfig$/;
const TS =
  /\.(ts|tsx|js|mjs|cjs|json|jsonc)$|^(eslint\.config\.mjs|knip\.json|\.prettierrc\.json|\.prettierignore|pnpm-lock\.yaml)$/;
const PYTHON =
  /^(services\/document-service|tests\/roundtrip)\/.*\.(py|toml|txt|json)$|^scripts\/check-code-shape\.py$|^config\/quality\/python-/;

/** @type {Array<Record<string, any>>} */
export const CHECKS = [
  // Kotlin (CE01, CE04): ArchUnit runs inside the tests (`pnpm test:kotlin`, CI job kotlin); `layers` checks its wiring
  {
    id: 'ktlint',
    run: 'node scripts/run.mjs gradle ktlintCheck --continue',
    paths: KOTLIN,
    ci: 'kotlin',
    ciTool: true,
  },
  {
    id: 'detekt',
    run: 'node scripts/run.mjs gradle detekt --continue',
    paths: KOTLIN,
    ci: 'kotlin',
    ciTool: true,
    reports: [{ file: 'detekt.sarif', kind: 'detekt-merge' }],
  },
  // TypeScript (CE02, CE03, CE05)
  {
    id: 'eslint',
    run: 'pnpm lint:ts',
    paths: TS,
    ci: 'ts',
    ciTool: true,
    reports: [
      { file: 'eslint.sarif', kind: 'eslint-json', run: 'pnpm exec eslint . --format json' },
    ],
  },
  { id: 'prettier', run: 'pnpm lint:format', paths: TS, ci: 'ts', ciTool: true },
  { id: 'typecheck', run: 'pnpm -r --if-present typecheck', paths: TS, ci: 'ts', ciTool: true },
  { id: 'depcruise', run: 'pnpm -r --if-present depcruise', paths: TS, ci: 'ts', ciTool: true },
  { id: 'knip', run: 'pnpm lint:knip', paths: TS, ci: 'ts', ciTool: true },
  // Python (CE06)
  {
    id: 'ruff',
    run: 'node scripts/run.mjs python-lint',
    paths: PYTHON,
    ci: 'python',
    ciTool: true,
    tool: 'uv',
    hint: 'install uv: https://docs.astral.sh/uv/getting-started/installation/',
    reports: [
      {
        file: 'ruff.sarif',
        kind: 'sarif-stdout',
        cwd: 'services/document-service',
        run: 'uv run ruff check . ../../tests/roundtrip --output-format sarif --exit-zero',
      },
    ],
  },
  {
    id: 'python-shape',
    run: 'node scripts/run.mjs python-shape',
    paths: PYTHON,
    ci: 'python',
    ciTool: true,
    tool: 'uv',
    hint: 'install uv: https://docs.astral.sh/uv/getting-started/installation/',
  },
  {
    id: 'python-baseline',
    run: 'node scripts/check-python-baseline.mjs',
    paths: PYTHON,
    ci: null,
    tool: 'uv',
    hint: 'install uv: https://docs.astral.sh/uv/getting-started/installation/',
  },
  {
    id: 'import-linter',
    run: 'uv run --with import-linter lint-imports',
    cwd: 'services/document-service',
    paths: PYTHON,
    ci: 'python',
    ciTool: true,
    tool: 'uv',
    hint: 'install uv: https://docs.astral.sh/uv/getting-started/installation/',
  },
  {
    id: 'mypy',
    run: 'uv run mypy src',
    cwd: 'services/document-service',
    paths: PYTHON,
    ci: null,
    disabled:
      'mypy is configured ([tool.mypy]) but not in uv.lock and has no error baseline yet (CE06): add it and a baseline, then remove `disabled`',
  },
  // Other files (CE07, CE08, CE09)
  {
    id: 'shell',
    run: 'pnpm lint:shell',
    paths: /\.sh$|^\.gitattributes$|^scripts\/(lint-shell|shell-baseline)/,
    ci: 'shell',
    ciTool: true,
    tool: 'shellcheck+shfmt',
    hint: 'on the Linux host: sudo apt-get install -y shellcheck shfmt (macOS: brew install shellcheck shfmt)',
  },
  {
    id: 'docker',
    run: 'node scripts/lint-docker.mjs',
    paths: /(^|\/)Dockerfile[\w.-]*$|^\.hadolint|^scripts\/(lint-docker|lint-baselines\/docker)/,
    ci: 'filelint',
    ciTool: true,
    skipExit: 2,
    tool: 'hadolint',
  },
  {
    id: 'k8s',
    run: 'node scripts/lint-k8s.mjs',
    paths: /^deploy\/.*\.ya?ml$|^\.(kube-linter|yamllint)|^scripts\/(lint-k8s|lint-baselines\/k8s)/,
    ci: 'filelint',
    ciTool: true,
    skipExit: 2,
    tool: 'kube-linter',
  },
  {
    id: 'workflows',
    run: 'node scripts/lint-workflows.mjs',
    paths: /^\.github\/workflows\/|^scripts\/(lint-workflows|lint-baselines\/workflows)/,
    ci: 'filelint',
    ciTool: true,
    skipExit: 2,
    tool: 'actionlint',
  },
  {
    id: 'markdown',
    run: 'node scripts/lint-md.mjs',
    paths: /\.md$|^\.markdownlint|^scripts\/(lint-md|lint-baselines\/md)/,
    ci: 'filelint',
    ciTool: true,
    skipExit: 2,
    tool: 'markdownlint-cli2',
    hint: 'run pnpm vm vm-lint-tools-install.sh (pulls the pinned container image)',
  },
  {
    id: 'semgrep',
    run: 'node scripts/scan-semgrep.mjs',
    paths:
      /\.(kt|tsx?|js|mjs|py)$|^\.semgrepignore$|^config\/security\/semgrep|^scripts\/(scan-semgrep|vm-semgrep)/,
    ci: 'semgrep',
    ciTool: true,
    skipExit: 2,
    tool: 'semgrep',
    hint: 'run pnpm vm vm-semgrep-install.sh',
  },
  // Repository checks (CE01 to CE09 and the contract, docs and flag checks): node only, run by the CI job `lint`
  {
    id: 'layers',
    run: 'pnpm layers:check',
    paths:
      /^(apps|services|libs|jurisdictions)\/|^docs\/engineering\/service-types\.yaml$|^scripts\/(check-layers|lib\/dependency-cruiser)|^\.github\/workflows\/ci\.yml$/,
    ci: 'lint',
    ciTool: true,
  },
  {
    id: 'contracts',
    run: 'pnpm contracts:check',
    paths:
      /^(contracts|packages\/api-types)\/|^scripts\/(check-contracts|contract|event|service-calls|nats|lib\/(nats|service-calls|kotlin))|^(services|apps)\/.*\/(src|test)\//,
    ci: 'lint',
    ciTool: true,
  },
  {
    id: 'api-types',
    run: 'pnpm --filter @taxfiller/api-types check',
    paths: /^contracts\/openapi\/|^packages\/api-types\//,
    ci: 'lint',
    ciTool: true,
  },
  {
    id: 'gateway',
    run: 'pnpm gateway:check',
    paths: /^(deploy|contracts)\/|^scripts\/(kong|web-headers)/,
    ci: 'lint',
    ciTool: true,
  },
  {
    id: 'config',
    run: 'pnpm config:check',
    paths: /^(config|deploy)\/|^scripts\/config-schema|application.*\.ya?ml$/,
    ci: 'lint',
    ciTool: true,
  },
  {
    id: 'legal',
    run: 'pnpm legal:check',
    paths: /legal|cookie|consent|^apps\/(client|admin)\/src\//i,
    ci: 'lint',
    ciTool: true,
  },
  {
    id: 'migrations',
    run: 'pnpm migrations:check',
    paths: /migration|^scripts\/check-migrations/,
    ci: 'lint',
    ciTool: true,
  },
  {
    id: 'rulepacks',
    run: 'pnpm rulepacks:check && pnpm rulepacks:golden',
    paths:
      /^(services\/tax-engine|jurisdictions)\/|^scripts\/(rulepacks|packflatten|lib\/(rulepacks|packflatten|packlanguages))/,
    ci: 'lint',
    ciTool: true,
  },
  {
    id: 'authz',
    run: 'pnpm authz:check',
    paths:
      /^(contracts|packages\/authz)\/|^scripts\/(authz|audit|firm)|^services\/.*\/src\/(main|test)\//,
    ci: 'lint',
    ciTool: true,
  },
  {
    id: 'test-quality',
    run: 'pnpm test:quality',
    paths: /(^|\/)(tests?|__tests__)\/|\.(test|spec)\.|Test\.kt$|^scripts\/test-quality/,
    ci: 'lint',
    ciTool: true,
  },
  {
    id: 'flags',
    run: 'pnpm flags:check',
    paths: /^flags\/|^scripts\/check-flags/,
    ci: 'flags',
    ciTool: true,
  },
  {
    id: 'docs',
    run: 'pnpm docs:check',
    paths: /^docs\/|\.md$|^scripts\/check-docs/,
    ci: 'docs',
    ciTool: true,
  },
  { id: 'secrets', run: 'pnpm check:secrets', paths: NOT_DOCS, ci: 'scan-secrets', ciTool: true },
];

/**
 * The ids of the checks `ci` hands to the CI job `lint` for a list of changed files (all of them when `everything`).
 * Prose (*.md) never starts them: a docs-only change runs only the docs check.
 */
export function lintChecksFor(changed, everything = false) {
  const files = changed.filter((f) => !f.endsWith('.md'));
  return CHECKS.filter((c) => c.ci === 'lint')
    .filter((c) => everything || files.some((f) => c.paths.test(f)))
    .map((c) => c.id);
}

/**
 * What happens to a check that did not run normally: a skip (reason names the tool and the way to install it)
 * or a failure. `strict` turns a skip into a failure only when CI is expected to have the tool.
 * @returns {{status: 'skip'|'fail', reason: string}}
 */
export function skipOutcome(check, reason, strict) {
  if (check.disabled) return { status: 'skip', reason: check.disabled };
  const failing = strict && check.ciTool === true;
  return { status: failing ? 'fail' : 'skip', reason };
}

/** The line printed for a missing tool: names the tool and how to install it. */
export function missingToolLine(check) {
  const hint = check.hint ? ` (${check.hint})` : '';
  return `${check.tool} is not installed${hint}`;
}

/** Parses the command line of scripts/lint.mjs; `env` supplies LINT_STRICT, LINT_REPORTS. */
export function parseArgs(argv, env = {}) {
  const args = {
    strict: env.LINT_STRICT === '1',
    reports: env.LINT_REPORTS === '1',
    only: null,
    skip: [],
    list: false,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--strict') args.strict = true;
    else if (arg === '--reports') args.reports = true;
    else if (arg === '--list') args.list = true;
    else if (arg === '--only') args.only = (argv[++i] ?? '').split(',').filter(Boolean);
    else if (arg === '--skip') args.skip = (argv[++i] ?? '').split(',').filter(Boolean);
    else if (arg !== '--') throw new Error(`unknown argument: ${arg}`);
  }
  return args;
}

/** The checks to run for the arguments; an unknown id is an error. */
export function selectChecks(args, checks = CHECKS) {
  const known = new Set(checks.map((c) => c.id));
  for (const id of [...(args.only ?? []), ...args.skip]) {
    if (!known.has(id)) throw new Error(`unknown check: ${id} (pnpm lint --list)`);
  }
  return checks.filter(
    (c) => (!args.only || args.only.includes(c.id)) && !args.skip.includes(c.id),
  );
}
