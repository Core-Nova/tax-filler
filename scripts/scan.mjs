// Security scans with the severity policy (P03; docs/security/scanning.md). The scanners run in containers on the Linux
// host (the WSL VM on Windows, scripts/vm-scan-*.sh through scripts/lib/linux-host.mjs; plain Docker on Linux and in CI),
// the verdict comes from scripts/scan-policy.mjs and config/security/scan-allowlist.yaml and the reviewed .trivyignore.yaml (Trivy format).
//   pnpm scan:deps                 osv-scanner over pnpm-lock.yaml, every uv.lock and the Gradle lock files
//   pnpm scan:secrets [mode]       gitleaks: diff (default) | history | range <git range>
//   pnpm scan:semgrep [--update]   Semgrep (open-source packs for Kotlin, TypeScript, Python) against its baseline (CE09)
//   pnpm security:scan             deps, secrets over the full history and semgrep, one after the other (CE09)
//   pnpm scan:image <name>...      builds the image(s), then Trivy; `--no-build` scans the image that exists;
//                                  `--all` scans every image, `--changed <base>` the images of the changed projects
//   pnpm scan:images               lists the images (derived from the Dockerfiles)
// Exit status 1 when the policy fails: a HIGH or CRITICAL vulnerability with a fix, or any secret, not on the allowlist.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runRepoScript } from './lib/linux-host.mjs';
import { computeAffected, loadModel } from './ci-affected.mjs';
import {
  evaluate,
  formatReport,
  normalizeGitleaks,
  normalizeOsv,
  normalizeTrivy,
  parseAllowlist,
  parseTrivyIgnore,
  shouldFail,
} from './scan-policy.mjs';
import { run as runSemgrep } from './scan-semgrep.mjs';
import { findImage, imageTargets, lockfileTargets } from './scan-targets.mjs';

const root = resolve(fileURLToPath(import.meta.url), '..', '..');
const out = join(root, 'build', 'scan');
const ALLOWLIST = join(root, 'config', 'security', 'scan-allowlist.yaml');
const TRIVY_IGNORE = join(root, '.trivyignore.yaml');
const GRADLE_INIT = 'scripts/gradle/dependency-lock.init.gradle';

function readJson(file) {
  return JSON.parse(readFileSync(file, 'utf8'));
}

function readOr(file, fallback) {
  return existsSync(file) ? readFileSync(file, 'utf8') : fallback;
}

// two reviewed files: the package-wide entries of config/security/scan-allowlist.yaml and the Trivy-format
// .trivyignore.yaml (one advisory id each, at most 90 days; the same file is handed to Trivy by vm-scan-image.sh)
function loadAllowlist(scanner) {
  const listed = parseAllowlist(readOr(ALLOWLIST, 'entries: []'));
  const ignored = parseTrivyIgnore(readOr(TRIVY_IGNORE, 'vulnerabilities: []'));
  return {
    entries: [...listed.entries, ...ignored.entries].filter((e) => e.scanners.includes(scanner)),
    problems: [...listed.problems, ...ignored.problems],
  };
}

function judge(scanner, findings, { reportUnused = true } = {}) {
  const { entries, problems } = loadAllowlist(scanner);
  const verdict = evaluate(findings, entries);
  // one image alone cannot tell that an entry covers nothing: the entry may be for another image
  if (!reportUnused) verdict.unused = [];
  console.log(formatReport(scanner, findings, verdict, problems));
  return shouldFail(verdict, problems) ? 1 : 0;
}

function gradleLockfiles() {
  const gradlew = join(root, process.platform === 'win32' ? 'gradlew.bat' : 'gradlew');
  console.log('scan:deps: writing Gradle lock files (resolving every configuration)');
  execFileSync(
    process.platform === 'win32' ? `"${gradlew}"` : gradlew,
    ['--init-script', GRADLE_INIT, 'resolveForLocks', '--write-locks', '-q', '--continue'],
    { cwd: root, stdio: 'inherit', shell: process.platform === 'win32' },
  );
}

function removeGradleLockfiles(model) {
  for (const project of [{ dir: 'buildSrc' }, ...model.kotlin])
    rmSync(join(root, project.dir, 'gradle.lockfile'), { force: true });
  // Gradle also locks the version catalogue of settings.gradle.kts, in a file of its own at the root
  rmSync(join(root, 'settings-gradle.lockfile'), { force: true });
}

function scanDeps(argv) {
  const model = loadModel(root);
  const withGradle = !argv.includes('--no-gradle');
  if (withGradle) gradleLockfiles();
  try {
    const files = lockfileTargets(root, model, { withGradle });
    console.log(`scan:deps: ${files.length} lock files`);
    const status = runRepoScript('vm-scan-osv.sh', files);
    if (status !== 0) return status;
    return judge('deps', normalizeOsv(readJson(join(out, 'osv.json'))));
  } finally {
    if (withGradle) removeGradleLockfiles(model);
  }
}

function scanSecrets(argv) {
  const mode = argv[0] ?? 'diff';
  const status = runRepoScript('vm-scan-secrets.sh', argv.length ? argv : [mode]);
  if (status !== 0) return status;
  return judge('secrets', normalizeGitleaks(readJson(join(out, 'gitleaks.json'))));
}

function imagesToScan(argv) {
  if (argv.includes('--all')) return imageTargets(root).map((i) => i.name);
  const at = argv.indexOf('--changed');
  if (at >= 0) {
    const files = execFileSync('git', ['diff', '--name-only', `${argv[at + 1]}...HEAD`], {
      cwd: root,
      encoding: 'utf8',
    }).split(/\r?\n/);
    return computeAffected(root, files.filter(Boolean)).images.map((i) => i.name);
  }
  return argv.filter((a) => !a.startsWith('--'));
}

function scanImage(argv) {
  const names = imagesToScan(argv);
  if (names.length === 0) {
    console.log('scan:image: no image to scan');
    return 0;
  }
  let failed = 0;
  for (const name of names) {
    findImage(root, name); // a clear error for an unknown name
    if (
      !argv.includes('--no-build') &&
      runRepoScript('docker-build-all.sh', ['--pull', name]) !== 0
    )
      return 1;
    if (runRepoScript('vm-scan-image.sh', [name]) !== 0) return 1;
    failed += judge('image', normalizeTrivy(readJson(join(out, `trivy-${name}.json`)), name), {
      reportUnused: false,
    });
  }
  return failed > 0 ? 1 : 0;
}

/** Everything that does not need a built image, one after the other; the status is the worst of them (CE09). */
function scanAll(argv) {
  const steps = [
    ['deps', () => scanDeps(argv)],
    ['secrets (full history)', () => scanSecrets(['history'])],
    ['semgrep', () => runSemgrep([])],
  ];
  const failed = [];
  for (const [name, step] of steps) {
    console.log(`\n== security:scan ${name}`);
    if (step() !== 0) failed.push(name);
  }
  console.log(failed.length ? `security:scan: failed: ${failed.join(', ')}` : 'security:scan: ok');
  return failed.length ? 1 : 0;
}

function main(argv) {
  const [command, ...rest] = argv;
  switch (command) {
    case 'deps':
      return scanDeps(rest);
    case 'secrets':
      return scanSecrets(rest);
    case 'semgrep':
      return runSemgrep(rest);
    case 'all':
      return scanAll(rest);
    case 'image':
      return scanImage(rest);
    case 'images':
      for (const image of imageTargets(root)) console.log(image.name);
      return 0;
    default:
      console.error(
        'usage: scan.mjs deps [--no-gradle] | semgrep [--update] | all [--no-gradle] | secrets [diff|history|range <r>] | image <name>...|--all|--changed <base> [--no-build] | images',
      );
      return 2;
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exit(main(process.argv.slice(2)));
}
