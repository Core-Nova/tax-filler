# Dependency, image and secret scanning (P03)

Four scanners run in CI on every change and once a night, and the same commands run on a developer machine.
Nothing here deploys, pushes or needs a secret.

| What                                                                 | Scanner                                                     | Local command                                              | CI job (`ci.yml`)                                  |
| -------------------------------------------------------------------- | ----------------------------------------------------------- | ---------------------------------------------------------- | -------------------------------------------------- |
| npm and pnpm (`pnpm-lock.yaml`), Python (`uv.lock`), Gradle          | osv-scanner (one tool for every ecosystem)                  | `pnpm scan:deps`                                           | `scan-deps`, when a manifest or lock file changed  |
| Container images, one per Dockerfile and per `worker-<cc>` stage     | Trivy (OS packages and the libraries inside the image)      | `pnpm scan:image <name>` (`--all`, `--changed <base>`)     | `scan-images`, one matrix entry per affected image |
| Secrets in the diff (pull request) and in the whole history (`main`) | gitleaks, with `.gitleaks.toml`; `pnpm check:secrets` stays | `pnpm scan:secrets [diff \| history \| range <git range>]` | `scan-secrets`, on every run                       |
| Security patterns in Kotlin, TypeScript and Python sources           | Semgrep (open-source engine and packs, no account)          | `pnpm scan:semgrep [--update]`                             | `scan-semgrep`, when a source file changed (CE09)  |

`pnpm security:scan` runs dependencies, secrets over the full history and Semgrep one after the other (images need a build
and stay separate). It reports every step and fails when one failed.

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

## Semgrep (CE09)

- **Rules**: `p/kotlin`, `p/typescript` and `p/python` of the public registry, fetched anonymously on every run (so rule
  updates arrive without a change here). No login, no token, `--metrics=off`, no version check; the engine is pinned
  (`scripts/vm-semgrep-install.sh`, version 1.100.0, a virtualenv in `~/.local/share/taxfiller-semgrep`, PyPI only;
  `pnpm vm vm-semgrep-install.sh`). It runs on the Linux host like the other scanners (`scripts/vm-semgrep.sh`).
  The tracked sources are copied to the host's own disk first: scanning through the WSL mount of drive C: took more than
  ten minutes, the copy about four.
- **Scope**: tracked `*.kt`, `*.ts`, `*.tsx`, `*.js`, `*.mjs` and `*.py` files, minus `.semgrepignore` (tests, fixtures,
  generated API types; tests are covered by review and the secret scan).
- **Baseline**: `config/security/semgrep-baseline.json`, one entry per rule and file with a `count` and a `reason`
  (no reason fails). More findings than `count` fail, fewer fail too (run `pnpm scan:semgrep -- --update`, which keeps
  the reasons and leaves new ones empty: write the reason before committing). The baseline only shrinks. Fix a true
  positive instead of baselining it.
- **First run (2026-12-18)**: 7 findings in 5 groups, all false positives or accepted by design (Fastify `reply.send`
  mistaken for Express `res.send`, the MD5 of the PDF trailer `/ID`, a localhost call in a backup script, a configured
  schema name in `text()`), each with its reason in the baseline.
- **Known gap**: Semgrep 1.100.0 reports `PartialParsing` warnings on 13 files (newer TypeScript and Kotlin syntax); those
  files are scanned up to the syntax it cannot read. The count is in the report (`build/scan/semgrep.json`, `errors`); raise
  the pin when a newer release parses them.
- **Full history**: a history scan that reads no commit fails (a git worktree cannot be read from the Linux side; scan a
  full clone). The first full-history scan (443 commits, 2026-12-18) found one made-up token in
  `scripts/kong-config.test.mjs`, allowed in `.gitleaks.toml`; no real secret.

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
- The two web images (`apps/client`, `apps/admin`) also upgrade the packages of their nginx base in the Dockerfile, nginx from
  the repository of nginx.org: that base is republished seldom, so a fresh pull alone left CRITICAL nginx advisories in.
- The images of the Kotlin services upgrade the system packages of `eclipse-temurin:21-jre` in the same way and remove
  `/usr/bin/pebble`, a tool of that base nothing here runs.
- In both cases a cached layer keeps the old packages: `--pull` with a new base, or `docker build --no-cache`, upgrades again.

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

## OWASP ZAP baseline (P10)

A passive scan of the running local stack: ZAP spiders each target for up to two minutes and reports what the answers
reveal (missing headers, cookie flags, leaks in the pages). It sends no attack traffic.

```
pnpm infra:up                  # and the stack: identity-service :8081, BFF :8080, web :8082
pnpm security:zap              # web, bff and identity (or: pnpm security:zap web | bff | identity)
```

- `scripts/vm-zap-baseline.sh` runs the image `ghcr.io/zaproxy/zaproxy` pinned by digest (the `stable` tag of
  2026-12-17, ZAP 2.17.1) as `zap-baseline.py` in a throw-away container (`--rm`; Docker Engine in the VM, never
  Docker Desktop). Targets are localhost only (`ZAP_WEB_URL`, `ZAP_BFF_URL`, `ZAP_IDENTITY_URL` change the port;
  the script refuses any other host). From the WSL VM the Windows host is reached through the VM's default gateway
  (WSL 2 NAT: `localhost` in the VM is not the host); in the Lima VM of a Mac through `host.lima.internal`; on Linux it uses `localhost` with `--network host`.
- Reports: `build/zap/<target>.html` and `.json` (git-ignored). The run fails (exit 1) when a FAIL or WARN is left
  after the rules files. Not part of CI yet (it needs the whole stack); run it before a release and after changing
  headers, cookies or the sign-in pages.
- Accepted findings: `.zap/rules.tsv` (all targets) and `.zap/rules.<target>.tsv`, one line per ZAP rule id:
  `<id> TAB IGNORE TAB <reason>`. A line without a reason is not accepted in review. Ignored alerts stay in the
  report. New rule ids from a ZAP update appear as WARN until they are fixed or accepted.
- Image update: pull `ghcr.io/zaproxy/zaproxy:stable`, take the new digest from `docker image inspect`, change it in
  the script, run the scan and triage the new findings.

### Triage of the first run (2026-12-17)

| Id                            | Risk (ZAP)    | Where                 | Finding                                                      | Result                                                                                                                                                                                                                  |
| ----------------------------- | ------------- | --------------------- | ------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 10038                         | Medium        | web (Expo dev server) | CSP header not set                                           | Accepted for the dev server. Production nginx sets it (`infra/docker/client-security-headers.conf`); a ZAP run against that nginx config showed no 10038.                                                               |
| 10020                         | Medium        | web (dev server)      | No anti-clickjacking header                                  | Accepted for the dev server; nginx sets `X-Frame-Options: DENY` and `frame-ancestors 'none'` (confirmed against nginx).                                                                                                 |
| 10055                         | Medium        | identity pages        | CSP without `base-uri`                                       | Fixed: `base-uri 'none'` in `WebHardeningConfig.kt`.                                                                                                                                                                    |
| 10055                         | Medium        | web, nginx config     | CSP `style-src 'unsafe-inline'`                              | Accepted: react-native-web writes style rules at run time; scripts stay `script-src 'self'`.                                                                                                                            |
| 10021                         | Low           | web (dev server)      | `X-Content-Type-Options` missing                             | Accepted for the dev server; nginx sets it.                                                                                                                                                                             |
| 10063                         | Low           | web (dev server)      | Permissions-Policy missing                                   | Accepted for the dev server; nginx sets it.                                                                                                                                                                             |
| 90004                         | Low           | BFF                   | CORP missing                                                 | Fixed: `Cross-Origin-Resource-Policy: same-site` (the web app in development shows page images from another port), plus COOP and COEP, in `apps/bff/src/securityHeaders.ts`. Confirmed by a rescan of the code (clean). |
| 90004                         | Low           | identity pages        | COOP, COEP, CORP missing                                     | Fixed in `WebHardeningConfig.kt` (`SecurityHeadersTest`). Not rescanned: the running identity-service is an older build.                                                                                                |
| 90004                         | Low           | web                   | COEP missing                                                 | Accepted: `require-corp` would block cross-origin resources (the pre-signed upload host) and nothing needs cross-origin isolation. COOP and CORP are set by nginx.                                                      |
| 10110                         | Low           | web (dev bundle)      | Dangerous JS functions                                       | Accepted: unminified framework code of the dev bundle; production has `script-src 'self'` without `unsafe-eval`.                                                                                                        |
| 2                             | Low           | web (dev bundle)      | Private IP disclosure                                        | Accepted: strings in third-party dev code.                                                                                                                                                                              |
| 10096                         | Low           | web (dev bundle)      | Unix timestamp disclosure                                    | Accepted: a number in third-party code.                                                                                                                                                                                 |
| 10027                         | Informational | web (dev bundle)      | Suspicious comments                                          | Accepted: dev bundle only.                                                                                                                                                                                              |
| 10031                         | Informational | identity `/login`     | User-controllable attribute (`lang`)                         | Accepted, false positive: the value is mapped through the closed language enum, never echoed.                                                                                                                           |
| 10049 / 10109 / 10111 / 10112 | Informational | all                   | Cacheability, modern web app, sign-in and session identified | Accepted: by design (answers are `no-store`, single-page app, the sign-in page sets its HttpOnly cookie).                                                                                                               |

Also changed on the BFF (not flagged, same class): every answer now carries `Content-Security-Policy` (`default-src 'none';
frame-ancestors 'none'`, only `frame-ancestors` for PDFs and images), `X-Frame-Options: DENY`, `Permissions-Policy`, and
`Strict-Transport-Security` when the cookies are Secure (TLS). Production serves the web export from nginx
(`infra/docker/client-nginx.conf`) and the API through Kong, which adds its own headers; the BFF now sets them itself so
a direct call or another gateway is covered. Tests: `apps/bff/test/securityHeaders.test.ts`,
`services/identity-service` `SecurityHeadersTest`, `scripts/web-headers.test.mjs` (nginx).
