// For the offline tests of owner-run scripts: runs a script with bash while its cluster and host commands are fakes that
// only write down what they were given, so a test can show what would be applied and that no credential is an argument.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const scripts = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
export const posix = (p) => p.replaceAll('\\', '/');
export const skipBash = spawnSync('bash', ['-c', 'true']).error ? 'bash is not available' : false;

const LOG = 'printf \'%s %s\\n\' "$(basename "$0")" "$*" >>"$FAKE_DIR/log"';
// kubectl also keeps a copy of every file it is given for a Secret or ConfigMap, under the key's name
export const KUBECTL = `#!/usr/bin/env bash
${LOG}
for a in "$@"; do
  case "$a" in --from-file=*) a="\${a#--from-file=}"; cp "\${a#*=}" "$FAKE_DIR/file-\${a%%=*}" ;; esac
done
case "$*" in *" -f -"*) cat >/dev/null ;; esac
[ -z "\${FAKE_MISSING:-}" ] || case "$*" in *"$FAKE_MISSING"*) exit 1 ;; esac
`;
export const LOGGED = `#!/usr/bin/env bash
${LOG}
`;
export const SUDO = `#!/usr/bin/env bash
${LOG}
exec "$@"
`;

const readIfThere = (file) => (existsSync(file) ? readFileSync(file, 'utf8') : '');

/** A folder with the given fakes ({name: text}) on the PATH; `log()` is what they were called with. */
export function fakeHost(fakes) {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'fake-host-'));
  mkdirSync(path.join(dir, 'bin'));
  for (const [name, text] of Object.entries(fakes)) {
    writeFileSync(path.join(dir, 'bin', name), text, { mode: 0o755 });
  }
  return {
    dir,
    read: (name) => readIfThere(path.join(dir, name)),
    write: (name, text) => {
      writeFileSync(path.join(dir, name), text);
      return posix(path.join(dir, name));
    },
    log: () => readIfThere(path.join(dir, 'log')),
  };
}

/** Runs scripts/<name> with the fakes first on the PATH (cygpath turns the folder into a Git Bash path on Windows). */
export function runFaked(host, name, args = [], env = {}) {
  const prefix =
    'if command -v cygpath >/dev/null; then FAKE_DIR="$(cygpath -u "$FAKE_DIR")"; fi; export FAKE_DIR; PATH="$FAKE_DIR/bin:$PATH" exec bash "$0" "$@"';
  const result = spawnSync('bash', ['-c', prefix, posix(path.join(scripts, name)), ...args], {
    encoding: 'utf8',
    env: {
      ...process.env,
      REPO: posix(path.join(scripts, '..')),
      FAKE_DIR: posix(host.dir),
      ...env,
    },
  });
  return { status: result.status, output: result.stdout + result.stderr };
}
