# Dependency, image and secret scanning (P03)

Three scanners run in CI on every change and once a night, and the same commands run on a developer machine.
Nothing here deploys, pushes or needs a secret.

| What                                                                 | Scanner                                                     | Local command                                              | CI job (`ci.yml`)                                  |
| -------------------------------------------------------------------- | ----------------------------------------------------------- | ---------------------------------------------------------- | -------------------------------------------------- |
| npm and pnpm (`pnpm-lock.yaml`), Python (`uv.lock`), Gradle          | osv-scanner (one tool for every ecosystem)                  | `pnpm scan:deps`                                           | `scan-deps`, when a manifest or lock file changed  |
| Container images, one per Dockerfile and per `worker-<cc>` stage     | Trivy (OS packages and the libraries inside the image)      | `pnpm scan:image <name>` (`--all`, `--changed <base>`)     | `scan-images`, one matrix entry per affected image |
| Secrets in the diff (pull request) and in the whole history (`main`) | gitleaks, with `.gitleaks.toml`; `pnpm check:secrets` stays | `pnpm scan:secrets [diff \| history \| range <git range>]` | `scan-secrets`, on every run                       |

`.github/workflows/security-nightly.yml` runs all of it at 03:17 UTC against every image and the full history, because
new advisories appear without a change to the repository.

## Policy

- **Fail**: a HIGH or CRITICAL vulnerability that has a fixed version (CVSS 7.0 and above; osv-scanner's `max_severity`,
  the advisory's own rating when there is no score, Trivy's severity), and every secret finding.
- **Report only**: MEDIUM and LOW, a HIGH or CRITICAL without a fixed version, and findings accepted on the allowlist.
- **Allowlist**: `config/security/scan-allowlist.yaml`. Every entry has `id` (an advisory id, an alias such as the CVE of a
  GHSA, a gitleaks rule, or `*` together with `package` for every advisory of that package), `scanner` (`deps`, `image`,
  `secrets`, or a list), `reason` and `expires` (a date at most 180 days ahead; `package` and `path`, a glob over the lock
  file, image or file, narrow it). An expired entry stops accepting the finding, so the build fails until someone fixes
  the finding or renews the entry with a new reason. An entry that covers nothing is listed as unused: remove it. The
  file is read by `scripts/scan-policy.mjs` (tests: `scripts/scan-policy.test.mjs`).
- Secrets: the allowlist of `.gitleaks.toml` is only for values that are synthetic for good (UUIDs, `dev-` defaults, the
  fake credentials of the checker's own tests, rule-pack deadline keys). A real secret is removed and rotated, and
  the report holds rule, file, line and commit only (`--redact`).

## How it works

- `scripts/scan.mjs` runs the scanner containers on the Linux host (`scripts/vm-scan-osv.sh`, `vm-scan-image.sh`,
  `vm-scan-secrets.sh` through `scripts/lib/linux-host.mjs`: the WSL VM on Windows, Docker itself on Linux and in CI;
  never Docker Desktop), then applies the policy. Reports are in `build/scan/` (git-ignored).
- Gradle has no lock files in this repository. `scripts/gradle/dependency-lock.init.gradle` is passed to one Gradle run
  (`--write-locks`) that writes a `gradle.lockfile` per project for osv-scanner; the files are removed afterwards and
  are git-ignored. The build itself is untouched.
- The lock file list and the image list are read from the repository (`scripts/scan-targets.mjs`: Dockerfiles in
  `apps/*` and `services/*`, `worker-<cc>` stages, `uv.lock` of every Python project), and `scripts/ci-affected.mjs`
  derives the `images` and `deps` outputs from the same graphs as the other jobs: nothing is hand-listed.
- `pnpm scan:image` builds the image with fresh base images (`docker-build-all.sh --pull`), then scans it.
  A scan of an image built a month ago reports base-image fixes that a rebuild already contains.

## Working with findings

1. Fix it: raise the dependency (a minor or patch bump first; `gradle/libs.versions.toml`, `package.json`, `pyproject.toml`),
   or rebuild the image with a fresh base.
2. If it cannot be fixed now, add an entry with the reason, the plan and an expiry date.
3. Run `pnpm scan:test` (the policy tests) when changing the scripts.

## Uploaded files (P08)

Files users upload are scanned at run time, not in CI: document-service streams every upload to ClamAV's clamd before it
parses it (flag `document.malware_scan`, on in every cluster environment; ClamAV runs in the data namespace,
`deploy/k8s/base/data/clamav.yaml`, and locally from docker-compose, profile `clamav`). A finding rejects the upload, no
verdict refuses it for now (fail closed). Polyglot files and PDFs with active content are refused, and the parsers run in a
sandboxed child process. Details: [document-service README](../../services/document-service/README.md), "Hostile uploads".
