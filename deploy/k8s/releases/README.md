# Releases: which image build an environment runs

One file per environment, `dev.json`, `staging.json` and `prod.json`, each optional. The overlay generator pins the images of
that environment by digest from it. Tags can be moved; a digest cannot. The files are committed because Argo CD renders the
overlays from git. CI writes them; nobody edits them by hand.

| File           | Written by                                                | When                                                |
| -------------- | --------------------------------------------------------- | --------------------------------------------------- |
| `dev.json`     | the bot commit of `.github/workflows/images.yml` (S15)    | after a green `ci` run on `main`                    |
| `staging.json` | the pull request of `.github/workflows/release.yml` (S17) | a tag `v1.4.0` is pushed; merging it is the release |
| `prod.json`    | the pull request of `.github/workflows/promote.yml` (S18) | started by hand; copies `staging.json` unchanged    |

None of them exists yet: until the first run on GitHub every environment uses the images the base names
(`localhost:5000/taxfiller/<name>:dev`), as before.

## The format

```json
{
  "registry": "ghcr.io/core-nova/tax-filler",
  "version": "1.4.0",
  "images": {
    "bff": { "tag": "sha-0123456789ab", "digest": "sha256:<64 hex characters>" }
  }
}
```

- `registry`: our GHCR, or `localhost:5000/taxfiller` for images built in the VM.
- `version`: staging and prod only.
- `images`: names from `IMAGE_SERVICES` in `scripts/k8s-gen-overlays.mjs`. A service that is not listed keeps the image of
  the base. An unknown name, a value that is not a digest or a foreign registry makes `pnpm k8s:gen` fail
  (`scripts/lib/releases.mjs`).

## What the generator does

`deploy/k8s/overlays/<env>/apps/kustomization.yaml` gets an `images:` block (new name and digest, the build as a comment).
Images from GHCR also get `imagePullSecrets: ghcr-pull` on every Deployment. **The Secret must exist before Argo CD syncs such
an environment**, because the packages are private: `scripts/vm-k8s-ghcr-pull-secret.sh <env>`
([deploy/platform/ghcr](../../platform/ghcr/README.md)). Steps and rollback: [runbook, section 13](../../../docs/operations/runbook.md).

Index of every document: [docs/README.md](../../../docs/README.md). Deployment overview: [deploy/README.md](../../README.md).
