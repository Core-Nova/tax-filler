// Markdown lint (CE08): markdownlint-cli2 on every tracked *.md. The tool runs as a pinned container in the Docker
// Engine of the Linux host (the host has no node, and no npm package is added to the repository); config in
// .markdownlint-cli2.jsonc. The image is pulled by scripts/vm-lint-tools-install.sh; the pin is the same here and there
// (a test compares them).
// Usage: node scripts/lint-md.mjs [--update]   (pnpm lint:md)
import { quoteAll, root, runLint, runOnHost, trackedFiles } from './lib/file-lint.mjs';

export const MARKDOWNLINT_IMAGE =
  'davidanson/markdownlint-cli2@sha256:173cb697a255a8a985f2c6a83b4f7a8b3c98f4fb382c71c45f1c52e4d4fed63a';

export const isMarkdown = (f) => f.endsWith('.md');

/** markdownlint-cli2 prints `file:line[:col] [error] MDxxx/name message`. */
export const fileOf = (line) => /^(.+?):\d+(?::\d+)? (?:error )?MD\d+/.exec(line)?.[1] ?? null;

/** The container command: the repository is mounted read-only, the globs of the config are replaced by the file list. */
export const command = (files) =>
  `docker run --rm -v "$PWD":/workdir:ro ${MARKDOWNLINT_IMAGE} --no-globs ${quoteAll(files)}`;

/** True when the Docker Engine of the Linux host has the pinned image (it is not pulled here: that is a download). */
export const imagePresent = (run = runOnHost) =>
  run(`docker image inspect ${MARKDOWNLINT_IMAGE} >/dev/null 2>&1 && echo present`).includes(
    'present',
  );

export const spec = {
  name: 'md',
  tool: 'markdownlint-cli2',
  hint: 'run pnpm vm vm-lint-tools-install.sh (pulls the pinned container image into the VM Docker Engine)',
  toolPresent: () => imagePresent(),
  files: () => trackedFiles(isMarkdown, root),
  command,
  fileOf,
};

if (process.argv[1]?.endsWith('lint-md.mjs')) process.exit(runLint(spec, process.argv.slice(2)));
