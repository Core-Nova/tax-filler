# Releases: digest pins for prod

`scripts/docker-build-all.sh` tags every image as `taxfiller/<service>:sha-<12 chars>` (the commit) and,
with `RELEASE_VERSION=1.4.0`, also as `taxfiller/<service>:1.4.0`. Tags can be moved; a digest cannot.
Prod pins the released images by digest.

## The file

`deploy/k8s/releases/prod.json` is optional. When a release is cut it is committed with the release
commit, because Argo CD renders the overlays from git. It maps each service to the sha256 digest of its
pushed image. Example of the format (not a real release):

```json
{
  "bff": "sha256:<64 hex characters>",
  "tax-engine": "sha256:<64 hex characters>"
}
```

Keys are service names from `IMAGE_SERVICES` in `scripts/k8s-gen-overlays.mjs`. Any other key, or a value
that is not a `sha256:` digest, makes `pnpm k8s:gen` fail. A service that is not listed keeps its tag.

## What the generator does

- No `prod.json`: `deploy/k8s/overlays/prod` is the same as before (images come from the base, `:dev`).
- `prod.json` present: `deploy/k8s/overlays/prod/apps/kustomization.yaml` gets an `images:` block, so the
  Deployments run `localhost:5000/taxfiller/<service>@sha256:...`. Dev and staging are not affected.

After changing the file run `pnpm k8s:gen`, then `pnpm k8s:render`, then commit.

Index of every document: [docs/README.md](../../../docs/README.md). Deployment overview: [deploy/README.md](../../README.md).
